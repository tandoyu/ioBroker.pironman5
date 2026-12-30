"""Original monochrome pictograms for the 128x64 OLED (GPL-2.0-only).

Generated at installation; no manufacturer artwork or fonts are copied.
Coordinates are defined on an abstract 24x24 grid.
"""
from pathlib import Path
from PIL import Image, ImageDraw
import sys

ICONS = {
    'icon_battery_40.png': (40,'battery'), 'icon_charge_16.png': (16,'charge'),
    'icon_charge_20.png': (20,'charge'), 'icon_cpu_24.png': (24,'cpu'),
    'icon_error_20.png': (20,'error'), 'icon_fan_24.png': (24,'fan'),
    'icon_hard_drive_20.png': (20,'disk'), 'icon_lan_20.png': (20,'lan'),
    'icon_network_20.png': (20,'network'), 'icon_plug_48.png': (48,'plug'),
    'icon_raid_20.png': (20,'raid'), 'icon_ram_24.png': (24,'ram'),
    'icon_sd_card_20.png': (20,'sd'), 'icon_temperature_24.png': (24,'temp'),
    'icon_unplug_48.png': (48,'unplug'), 'icon_usb_disk_20.png': (20,'usb'),
    'icon_wifi_20.png': (20,'wifi'), 'icon_device_48.png': (48,'device'),
    'icon_power_32.png': (32,'power'),
}

def draw_icon(size,kind):
    image=Image.new('RGBA',(72,72),(0,0,0,0))
    d=ImageDraw.Draw(image)
    w=(255,255,255,255)
    def coords(values): return tuple(round(v*3) for v in values)
    def line(points,width=1.6): d.line([coords(p) for p in points],fill=w,width=round(width*3),joint='curve')
    def rect(b,fill=False): d.rectangle(coords(b),outline=w,fill=w if fill else None,width=5)
    def ellipse(b,fill=False): d.ellipse(coords(b),outline=w,fill=w if fill else None,width=5)
    def arc(b,start,end): d.arc(coords(b),start,end,fill=w,width=5)
    if kind in ('cpu','device'):
        rect((5,5,19,19)); rect((9,9,15,15),True)
        for k in (7,12,17):
            line([(1,k),(5,k)]);line([(19,k),(23,k)]);line([(k,1),(k,5)]);line([(k,19),(k,23)])
    elif kind=='temp':
        line([(10,15),(10,4),(12,2),(14,4),(14,15)],1.8)
        ellipse((8,14,16,22));line([(12,8),(12,18)],2);ellipse((10,16,14,20),True)
        line([(16,5),(19,5)]);line([(16,10),(19,10)])
    elif kind=='ram':
        rect((2,6,22,17))
        for k in (5,10,15):rect((k,9,k+3,14),True)
        for k in (4,8,12,16,20):line([(k,17),(k,20)])
    elif kind=='wifi':
        for b in ((1,4,23,26),(5,8,19,22),(9,12,15,18)):arc(b,220,320)
        ellipse((10.5,17,13.5,20),True)
    elif kind=='error':
        ellipse((2,2,22,22));line([(12,6),(12,13)],2);ellipse((11,16,13,18),True)
    elif kind=='lan':
        rect((3,4,21,19));line([(6,7),(18,7)]);rect((8,16,16,21))
        for k in (7,10,13,16):line([(k,8),(k,12)])
    elif kind=='network':
        rect((9,2,15,8));rect((1,15,7,21));rect((17,15,23,21));line([(12,8),(12,12),(4,12),(4,15)]);line([(12,12),(20,12),(20,15)])
    elif kind in ('disk','raid'):
        rect((2,4,22,20));ellipse((5,7,15,17));ellipse((9,11,11,13),True);ellipse((18,15,20,17),True)
        if kind=='raid':line([(3,22),(21,22)])
    elif kind=='sd':
        line([(4,2),(15,2),(21,8),(21,22),(4,22),(4,2)])
        for k in (7,10,13):line([(k,4),(k,9)])
    elif kind=='usb':
        rect((7,8,17,22));rect((9,2,15,8));line([(11,4),(11,6)]);line([(13,4),(13,6)])
    elif kind=='fan':
        ellipse((2,2,22,22));ellipse((10,10,14,14),True)
        for b in ((8,4,16,11),(13,9,20,17),(4,13,12,20)):ellipse(b,True)
    elif kind=='battery':
        rect((3,6,20,18));rect((20,10,23,14),True);rect((6,9,16,15),True)
    elif kind=='charge':
        d.polygon([coords(p) for p in [(13,1),(5,13),(11,13),(9,23),(19,10),(13,10)]],fill=w)
    elif kind in ('plug','unplug'):
        rect((7,7,17,15));line([(9,7),(9,3)]);line([(15,7),(15,3)]);line([(12,15),(12,22)])
        if kind=='unplug':line([(2,22),(22,2)],2)
    elif kind=='power':
        arc((3,3,21,21),-50,230);line([(12,1),(12,12)],2)
    else: raise ValueError(kind)
    return image.resize((size,size),Image.Resampling.LANCZOS)

def generate(directory):
    directory=Path(directory)
    directory.mkdir(parents=True,exist_ok=True)
    for name,(size,kind) in ICONS.items():
        draw_icon(size,kind).save(directory/name)

if __name__=='__main__':
    generate(sys.argv[1])
