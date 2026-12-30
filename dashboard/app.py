#!/usr/bin/env python3
"""Local Pironman 5 control, using only Python's standard library."""
import json, os, re, time, threading, ipaddress, struct, socket
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

CONFIG = Path('/opt/pironman5/config.json')
HTML = Path(__file__).with_name('index.html')
LAN = ipaddress.ip_network(os.environ.get('PIRONMAN_LAN', '127.0.0.0/8'))
HOSTS = {'localhost:8095', '127.0.0.1:8095'} | {h.lower()+':8095' for h in os.environ.get('PIRONMAN_HOSTS','').split(',') if h}
LOCK = threading.RLock()
STYLES = ['solid','breathing','flow','flow_reverse','rainbow','rainbow_reverse','hue_cycle']
PAGES = ['mix','performance','ips','disk']
RULES = {
    'gpio_fan_mode': lambda v: type(v) is int and 0 <= v <= 4,
    'oled_enable': lambda v: type(v) is bool,
    'oled_brightness': lambda v: type(v) is int and 0 <= v <= 100,
    'oled_rotation': lambda v: type(v) is int and v in (0,180),
    'oled_sleep_timeout': lambda v: type(v) is int and 0 <= v <= 3600,
    'oled_pages': lambda v: type(v) is list and 0 < len(v) <= 4 and all(type(x) is str and x in PAGES for x in v) and len(set(v)) == len(v),
    'rgb_enable': lambda v: type(v) is bool,
    'rgb_color': lambda v: type(v) is str and re.fullmatch(r'#[0-9a-fA-F]{6}', v) is not None,
    'rgb_brightness': lambda v: type(v) is int and 0 <= v <= 100,
    'rgb_speed': lambda v: type(v) is int and 0 <= v <= 100,
    'rgb_style': lambda v: type(v) is str and v in STYLES,
}

def read_config():
    for _ in range(8):
        try:
            c = json.loads(CONFIG.read_text())
            if not isinstance(c.get('system'), dict):
                raise ValueError('Ungültige Konfiguration')
            return c
        except (ValueError, OSError):
            time.sleep(.08)
    raise RuntimeError('Pironman-Konfiguration momentan nicht lesbar.')

def public_config(c):
    return {k: c['system'].get(k) for k in RULES}

def update_config(changes):
    if not isinstance(changes, dict) or not changes or any(k not in RULES or not RULES[k](v) for k,v in changes.items()):
        raise ValueError('Ungültige Einstellung.')
    with LOCK:
        c = read_config()
        if c['system'].get('enable_history') is not False:
            raise RuntimeError('Historie ist nicht deaktiviert. Bitte Konfiguration prüfen.')
        if any(k not in c['system'] for k in changes):
            raise ValueError('Einstellung fehlt in der installierten Pironman-Version.')
        if all(c['system'].get(k) == v for k,v in changes.items()):
            return public_config(c)
        c['system'].update(changes)
        data = (json.dumps(c, ensure_ascii=False, indent=4) + '\n').encode()
        # Preserve the inode and its ACL. Avoid a truncate-before-write window.
        fd = os.open(CONFIG, os.O_RDWR | os.O_NOFOLLOW)
        try:
            size = os.fstat(fd).st_size
            data = data.ljust(size,b' ')
            if os.pwrite(fd,data,0) != len(data):
                raise OSError('Unvollständiger Schreibvorgang')
            os.fsync(fd)
        finally:
            os.close(fd)
        # Allow the vendor service to consume the file and write its accepted settings.
        time.sleep(1.5)
        actual = read_config()
        if any(actual['system'].get(k) != v for k,v in changes.items()):
            raise RuntimeError('Werte wurden nicht bestätigt. Bitte erneut laden.')
        return public_config(actual)

# The schedule controls only OLED/RGB enable flags. Other settings remain untouched.
SCHEDULE_PATH = Path('/var/lib/pironman5-control/schedule.json')
CHANNELS = ('oled', 'rgb')
DEFAULT_SCHEDULE = {
    'oled': {'enabled': False, 'off': '22:00', 'on': '07:00', 'desired': None},
    'rgb': {'enabled': False, 'off': '23:00', 'on': '08:00', 'desired': None},
}
SCHEDULE_ERROR = None

def valid_time(value):
    return isinstance(value, str) and re.fullmatch(r'(?:[01][0-9]|2[0-3]):[0-5][0-9]', value) is not None

def validate_schedule(value):
    if type(value) is not dict or set(value) != set(CHANNELS):
        raise ValueError('Ungültiger Zeitplan.')
    for channel, s in value.items():
        if (type(s) is not dict or set(s) != {'enabled','off','on'} or
            type(s['enabled']) is not bool or not valid_time(s['off']) or not valid_time(s['on'])):
            raise ValueError('Ungültiger Zeitplan für '+channel.upper())
        if s['enabled'] and s['off'] == s['on']:
            raise ValueError('Ein- und Ausschaltzeit müssen verschieden sein.')

def read_schedule():
    try:
        s = json.loads(SCHEDULE_PATH.read_text())
    except FileNotFoundError:
        return {k:dict(v) for k,v in DEFAULT_SCHEDULE.items()}
    if not isinstance(s, dict) or set(s)!=set(CHANNELS):
        raise RuntimeError('Zeitplandatei ungültig.')
    for key in CHANNELS:
        if type(s[key]) is not dict or set(s[key]) != {'enabled','off','on','desired'} or (s[key]['desired'] is not None and type(s[key]['desired']) is not bool):
            raise RuntimeError('Zeitplandatei ungültig.')
    validate_schedule({k:{a:b for a,b in v.items() if a!='desired'} for k,v in s.items()})
    return s

def save_schedule(s):
    tmp = SCHEDULE_PATH.with_suffix('.tmp')
    with open(tmp,'w') as f:
        os.chmod(tmp,0o600)
        json.dump(s,f,indent=2)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp,SCHEDULE_PATH)

def night(s, now=None):
    if not s['enabled']:
        return False
    now = now if now is not None else time.strftime('%H:%M')
    off,on = s['off'],s['on']
    return off <= now < on if off < on else now >= off or now < on

def schedule_view(c,s):
    config = dict(c)
    schedule = {}
    for channel in CHANNELS:
        item = s[channel]
        key = channel+'_enable'
        if item['desired'] is not None:
            config[key]=item['desired']
        schedule[channel] = {k:item[k] for k in ('enabled','off','on')}
        schedule[channel].update({'night':night(item),'actual_enabled':c.get(key)})
    return {'config':config,'schedule':schedule,'schedule_error':SCHEDULE_ERROR}

def apply_settings(patch, plan=None):
    global SCHEDULE_ERROR
    if type(patch) is not dict or any(k not in RULES or not RULES[k](v) for k,v in patch.items()):
        raise ValueError('Ungültige Einstellung.')
    if plan is not None:
        validate_schedule(plan)
    with LOCK:
        c = read_config()
        actual = public_config(c)
        s = read_schedule()
        old = json.dumps(s,sort_keys=True)
        if c['system'].get('enable_history') is not False:
            raise RuntimeError('Historie ist nicht deaktiviert. Bitte Konfiguration prüfen.')
        if any(k not in c['system'] for k in patch):
            raise ValueError('Einstellung fehlt in der installierten Pironman-Version.')
        hw = dict(patch)
        for channel in CHANNELS:
            item = s[channel]
            key = channel+'_enable'
            if plan is not None:
                item.update(plan[channel])
            # Capture preference before the first forced-off transition.
            if plan is not None and item['enabled'] and item['desired'] is None:
                if type(actual[key]) is not bool:
                    raise ValueError('Hardware-Einstellung fehlt: '+key)
                item['desired']=actual[key]
            if key in patch and (item['enabled'] or item['desired'] is not None):
                item['desired']=patch[key]
            if item['desired'] is not None:
                hw[key]=item['desired'] and not night(item)
        # Persist intent before touching hardware; a failed write is retried.
        if json.dumps(s,sort_keys=True)!=old:
            save_schedule(s)
        hw={k:v for k,v in hw.items() if actual.get(k)!=v}
        try:
            if hw:
                actual=update_config(hw)
            # A disabled schedule restores its previous manually selected state once.
            restored=False
            for item in s.values():
                if not item['enabled'] and item['desired'] is not None:
                    item['desired']=None
                    restored=True
            if restored:
                save_schedule(s)
        except (OSError,ValueError,RuntimeError) as e:
            SCHEDULE_ERROR=str(e)
            raise
        SCHEDULE_ERROR=None
        return schedule_view(actual,s)

def schedule_worker():
    global SCHEDULE_ERROR
    while True:
        try:
            with LOCK:
                s=read_schedule()
                if any(v['desired'] is not None for v in s.values()):
                    apply_settings({})
                else:
                    SCHEDULE_ERROR=None
        except (OSError,RuntimeError,ValueError) as e:
            if str(e)!=SCHEDULE_ERROR:
                print('Zeitsteuerung: '+str(e),flush=True)
            SCHEDULE_ERROR=str(e)
        time.sleep(10)


def number(path, scale=1):
    try:
        return round(int(Path(path).read_text().strip())/scale,1)
    except (OSError, ValueError):
        return None

def sensors():
    cpu = number('/sys/class/thermal/thermal_zone0/temp',1000)
    nvme = fan = None
    for p in Path('/sys/class/hwmon').glob('hwmon*'):
        try:
            name = (p/'name').read_text().strip()
        except OSError:
            continue
        if name == 'nvme' and nvme is None: nvme=number(p/'temp1_input',1000)
        if name == 'pwmfan': fan=number(p/'fan1_input')
    if fan is None:
        for p in Path('/sys/devices/platform/cooling_fan/hwmon').glob('*/fan1_input'):
            fan=number(p)
            if fan is not None: break
    ram = None
    try:
        m = {l.split(':')[0]:int(l.split()[1]) for l in Path('/proc/meminfo').read_text().splitlines() if l.startswith(('MemTotal:', 'MemAvailable:'))}
        ram = round((1-m['MemAvailable']/m['MemTotal'])*100)
    except (OSError,ValueError,KeyError,ZeroDivisionError): pass
    return {'cpu':cpu,'nvme':nvme,'fan':fan,'ram':ram}

def fan_curve():
    zone=Path('/sys/class/thermal/thermal_zone0')
    stages=[]
    for p in sorted(zone.glob('trip_point_*_type')):
        try:
            if p.read_text().strip()!='active':continue
            base=p.name[:-5]
            temp=number(zone/(base+'_temp'),1000)
            hyst=number(zone/(base+'_hyst'),1000)
            if temp is not None: stages.append({'temp':temp,'hyst':hyst,'pwm':None})
        except OSError:continue
    level=None
    pwm_levels=None
    for p in Path('/sys/class/thermal').glob('cooling_device*'):
        try:
            if (p/'type').read_text().strip()!='pwm-fan':continue
            level=number(p/'cur_state')
            for n in (p/'device/of_node/cooling-levels',Path('/sys/firmware/devicetree/base/cooling_fan/cooling-levels')):
                try:
                    raw=n.read_bytes()
                    vals=struct.unpack('>5I',raw)
                    if vals[0]==0 and max(vals)<=255:
                        pwm_levels=vals
                        break
                except (OSError,struct.error):pass
            break
        except OSError:continue
    if pwm_levels and len(stages)==4:
        for i,stage in enumerate(stages):stage['pwm']=round(pwm_levels[i+1]*100/255)
    pending=None
    try:
        boot=Path('/boot/firmware/config.txt').read_text()
        match=re.search(r'# BEGIN Pironman5 Control fan curve\s*(.*?)# END Pironman5 Control fan curve',boot,re.S)
        if match:
            v=dict(re.findall(r'dtparam=(fan_temp[0-3](?:_speed|_hyst)?)=(\d+)',match.group(1)))
            pending=[{'temp':int(v[f'fan_temp{i}'])/1000,'hyst':int(v[f'fan_temp{i}_hyst'])/1000,'pwm':round(int(v[f'fan_temp{i}_speed'])*100/255)} for i in range(4)]
    except (OSError,KeyError,ValueError):pass
    return {'level':level,'stages':stages,'configured':pending,'live_available':Path('/run/pironman5-fan-control.sock').exists()}

def update_fan_curve(payload):
    if type(payload) is not dict or set(payload)!={'temps'}:
        raise ValueError('Ungültige Lüfterkurve.')
    values=payload['temps']
    limits=[50000,60000,67500,75000]
    if type(values) is not list or len(values)!=4 or any(type(v) is not int or v<30000 or v>m or v%500 for v,m in zip(values,limits)) or any(b-a<2000 for a,b in zip(values,values[1:])):
        raise ValueError('Temperaturen außerhalb der erlaubten Grenzen.')
    with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as conn:
        conn.settimeout(6)
        conn.connect('/run/pironman5-fan-control.sock')
        conn.sendall((json.dumps(payload)+'\n').encode())
        with conn.makefile('rb') as f:
            raw=f.readline(4097)
        if len(raw)>4096:raise RuntimeError('Ungültige Antwort des Lüfterdienstes.')
    result=json.loads(raw)
    if 'error' in result:raise RuntimeError(result['error'])
    if result.get('temps')!=values:raise RuntimeError('Lüfterdienst hat die Werte nicht bestätigt.')
    return fan_curve()

class Handler(BaseHTTPRequestHandler):
    def log_request(self, code="-", size="-"):
        if self.path == "/api/status" and str(code) == "200":
            return
        super().log_request(code, size)
    def setup(self):
        super().setup()
        self.connection.settimeout(8)
    def respond(self, code, payload, mime='application/json'):
        b = json.dumps(payload,ensure_ascii=False).encode() if mime=='application/json' else payload
        self.send_response(code)
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Content-Length',str(len(b)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(b)
    def allowed(self):
        ip=ipaddress.ip_address(self.client_address[0])
        return (ip.is_loopback or ip in LAN) and self.headers.get('Host','').lower() in HOSTS
    def do_GET(self):
        if not self.allowed(): return self.respond(403,{'error':'Nur im lokalen Heimnetz verfügbar.'})
        try:
            if self.path=='/':
                return self.respond(200,HTML.read_bytes(),'text/html')
            if self.path=='/api/status':
                with LOCK: data=schedule_view(public_config(read_config()),read_schedule())
                return self.respond(200,{**data,'sensors':sensors(),'fan_curve':fan_curve()})
            return self.respond(404,{'error':'Nicht gefunden'})
        except (OSError,RuntimeError,ValueError) as e:
            return self.respond(503,{'error':str(e)})
    def do_POST(self):
        if not self.allowed(): return self.respond(403,{'error':'Zugriff verweigert.'})
        origin=self.headers.get('Origin')
        if self.headers.get('X-Pironman-Control')!='1' or (origin and origin.lower()!='http://'+self.headers.get('Host','').lower()):
            return self.respond(403,{'error':'Ungültige Anfrage.'})
        if self.path not in ('/api/config','/api/fan-curve','/api/settings'): return self.respond(404,{'error':'Nicht gefunden'})
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<=4096 or self.headers.get_content_type()!='application/json':
                raise ValueError('Ungültige Anfrage.')
            changes=json.loads(self.rfile.read(n))
            if self.path=='/api/fan-curve':
                return self.respond(200,{'fan_curve':update_fan_curve(changes)})
            if self.path=='/api/settings':
                if type(changes) is not dict or set(changes)!={'config','schedule'}:
                    raise ValueError('Ungültige Anfrage.')
                return self.respond(200,apply_settings(changes['config'],changes['schedule']))
            if not changes:
                raise ValueError('Keine Änderung.')
            return self.respond(200,apply_settings(changes))
        except ValueError as e: return self.respond(400,{'error':str(e)})
        except (OSError,RuntimeError) as e: return self.respond(503,{'error':str(e)})

if __name__=='__main__':
    threading.Thread(target=schedule_worker,daemon=True).start()
    ThreadingHTTPServer(('0.0.0.0',8095),Handler).serve_forever()
