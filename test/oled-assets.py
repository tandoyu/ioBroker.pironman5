"""Offline OLED rendering smoke test, no GPIO import or hardware access."""
import ast
import importlib.util
import pathlib
import sys
import tarfile
import tempfile
import subprocess
import types
from PIL import Image,ImageDraw,ImageFont
root=pathlib.Path(__file__).resolve().parents[1]
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec)
    sys.modules[name]=module
    spec.loader.exec_module(module)
    return module

with tempfile.TemporaryDirectory() as tmp:
    target=pathlib.Path(tmp)
    for name in ('pironman5','pm_auto','sf_rpi_status'):
        with tarfile.open(root/'vendor'/name/'source.tar.gz') as t:
            for member in t.getmembers():
                assert member.isfile()
                assert pathlib.Path(member.name).suffix in ('.py','.md','.toml','.in') or pathlib.Path(member.name).name=='LICENSE', member.name
            t.extractall(target,filter='data')
    subprocess.run([sys.executable,str(root/'installer/patch-vendor.py'),tmp],check=True)
    pm=target/'pm_auto/pm_auto'
    icons=load('own_icons',root/'installer/create-icons.py')
    icons.generate(pm/'assets/icons')
    # Import the pure modules without executing pm_auto hardware startup.
    for name,folder in [('pm_auto',pm),('pm_auto.libs',pm/'libs')]:
        package=types.ModuleType(name)
        package.__path__=[str(folder)]
        sys.modules[name]=package
    # Resource module uses importlib.resources.files; give a real package spec.
    sys.modules['pm_auto'].__spec__=importlib.util.spec_from_file_location('pm_auto',pm/'__init__.py',submodule_search_locations=[str(pm)])
    utils=load('pm_auto.libs.utils',pm/'libs/utils.py')
    load('pm_auto.libs.oled_page',pm/'libs/oled_page.py')
    for f in ('UbuntuSans-Regular.ttf','UbuntuMono-Regular.ttf','Minecraftia-Regular.ttf'):
        assert ImageFont.truetype(utils.get_font(f),14).getlength('192.168.1.32')>0
    for name,(size,kind) in icons.ICONS.items():
        im=Image.open(pm/'assets/icons'/name)
        assert im.size==(size,size) and im.mode=='RGBA' and im.getchannel('A').getbbox()
    # Check every referenced image exists after generation.
    for p in (pm/'addons/oled/pages').glob('*.py'):
        tree=ast.parse(p.read_text())
        for call in ast.walk(tree):
            if isinstance(call,ast.Call) and isinstance(call.func,ast.Name) and call.func.id=='get_icon':
                assert pathlib.Path(utils.get_icon(call.args[0].value)).is_file(), (p,call.args[0].value)
    # Execute only pure drawing methods extracted from the SSD1306 class.
    tree=ast.parse((pm/'libs/ssd1306.py').read_text())
    methods=[]
    for node in ast.walk(tree):
        if isinstance(node,ast.FunctionDef) and node.name in ('draw_text','draw_icon','draw_bar_graph_horizontal','draw_bar_graph_vertical','draw_pieslice_chart'):
            methods.append(node)
    ns={'Image':Image,'ImageFont':ImageFont,'ImageDraw':ImageDraw}
    exec(compile(ast.Module(body=methods,type_ignores=[]),'draw-methods','exec'),ns)
    class MockOLED:
        def __init__(self):
            self.image=Image.new('1',(128,64)); self.draw=ImageDraw.Draw(self.image)
            self.font_path=utils.get_font('UbuntuSans-Regular.ttf')
        def clear(self):self.image.paste(0,(0,0,128,64))
        def display(self):assert self.image.getbbox() is not None
    for name in ('draw_text','draw_icon','draw_bar_graph_horizontal','draw_bar_graph_vertical','draw_pieslice_chart'):
        if name in ns:setattr(MockOLED,name,ns[name])
    data={'ips':{'eth0':'255.255.255.255'},'cpu_temperature':75.5,'cpu_percent':100,'memory_percent':100,
          'disks':{'mmcblk0':types.SimpleNamespace(type='sd',total=32*1024**3,_used=12*1024**3,_percent=37),'nvme0n1':types.SimpleNamespace(type='nvme',total=250*1024**3,_used=120*1024**3,_percent=48)}}
    cfg={'scroll_interval':5,'temperature_unit':'C'}
    for module,cls in [('mix','PageMix'),('ips','PageIPs'),('disks','PageDisks')]:
        page=load('page_'+module,pm/'addons/oled/pages'/f'{module}.py')
        oled=MockOLED()
        getattr(page,cls)().main(oled,data,cfg)
        assert oled.image.getbbox()
        print('OLED page rendered:',module)
    print('All source archives, font references and OLED assets verified.')
