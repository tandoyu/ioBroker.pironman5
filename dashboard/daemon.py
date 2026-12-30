#!/usr/bin/python3
"""Restricted root service: only four active CPU fan temperature trips, never PWM or critical trips."""
import json, os, pwd, socket, struct, tempfile, time
from pathlib import Path
DEFAULT=[50000,60000,67500,75000]
ZONE=Path('/sys/class/thermal/thermal_zone0')
STATE=Path('/var/lib/pironman5-fan-control/curve.json')
def validate(values):
    if type(values) is not list or len(values)!=4 or any(type(v) is not int or v<30000 or v>limit or v%500 for v,limit in zip(values,DEFAULT)):
        raise ValueError('Temperaturen müssen im erlaubten Bereich liegen (30 °C bis Werksschwelle, 0,5-Grad-Schritte).')
    if any(b-a<2000 for a,b in zip(values,values[1:])):
        raise ValueError('Mindestens 2 °C Abstand zwischen den Stufen.')
    return values
def paths():
    if 'Raspberry Pi 5' not in Path('/proc/device-tree/model').read_text(errors='replace'):
        raise RuntimeError('Kein Raspberry Pi 5 erkannt.')
    if (ZONE/'type').read_text().strip().replace('_','-')!='cpu-thermal':
        raise RuntimeError('CPU-Thermalsensor nicht erkannt.')
    if (ZONE/'trip_point_0_type').read_text().strip()!='critical':
        raise RuntimeError('Unerwartete thermische Schutzschwelle.')
    if any((ZONE/f'trip_point_{i}_type').read_text().strip()!='active' for i in range(1,5)):
        raise RuntimeError('Vier aktive Lüfterstufen nicht erkannt.')
    if not any((p/'type').read_text().strip()=='pwm-fan' and (p/'max_state').read_text().strip()=='4' for p in Path('/sys/class/thermal').glob('cooling_device*')):
        raise RuntimeError('PWM-Lüfter mit vier Stufen nicht erkannt.')
    return [ZONE/f'trip_point_{i}_temp' for i in range(1,5)]
def read(ps):return [int(p.read_text()) for p in ps]
def write(ps,target):
    # Decrease low to high; increase high to low. Preserve ordered trips at intermediate steps.
    for i in range(4):
        if target[i]<int(ps[i].read_text()):ps[i].write_text(str(target[i]))
    for i in reversed(range(4)):
        if target[i]>int(ps[i].read_text()):ps[i].write_text(str(target[i]))
    if read(ps)!=target:raise RuntimeError('Kernel hat die Werte nicht bestätigt.')
def save(values):
    fd,tmp=tempfile.mkstemp(dir=STATE.parent,prefix='.curve-')
    try:
        with os.fdopen(fd,'w') as f:
            json.dump(values,f);f.flush();os.fsync(f.fileno())
        os.replace(tmp,STATE)
    finally:
        if os.path.exists(tmp):os.unlink(tmp)
def change(ps,values,persist=True):
    validate(values)
    old=read(ps)
    try:
        write(ps,values)
        if persist:save(values)
    except Exception as e:
        try:write(ps,old)
        except Exception as rollback:raise RuntimeError(f'Änderung fehlgeschlagen: {e}; Rücksetzung prüfen: {rollback}') from e
        raise
    return {'temps':read(ps)}
def serve():
    uid=pwd.getpwnam('pironman-control').pw_uid
    ps=paths()
    if STATE.exists():
        change(ps,json.loads(STATE.read_text()),False)
    # The listener is supplied by the systemd socket unit; no TCP listener.
    listener=socket.socket(fileno=3)
    while True:
        conn,_=listener.accept()
        with conn:
            conn.settimeout(4)
            try:
                _,peer_uid,_=struct.unpack('3i',conn.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,12))
                if peer_uid!=uid:raise PermissionError('Unzulässiger Benutzer.')
                with conn.makefile('rb') as f:
                    raw=f.readline(1025)
                if len(raw)>1024 or not raw.endswith(b'\n'):raise ValueError('Ungültige Anfrage.')
                req=json.loads(raw)
                if req=={'status':True}:ans={'temps':read(paths())}
                elif type(req) is dict and set(req)=={'temps'}:ans=change(paths(),req['temps'])
                else:raise ValueError('Ungültige Anfrage.')
            except (OSError,ValueError,TypeError,RuntimeError) as e:
                ans={'error':str(e)}
            try:conn.sendall((json.dumps(ans)+'\n').encode())
            except OSError:pass
if __name__=='__main__':serve()
