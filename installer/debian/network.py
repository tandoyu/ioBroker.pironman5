"""Find one trusted physical interface on a private IPv4 LAN, without traffic."""
import ipaddress, json, subprocess, sys
def ip(*args):
    return json.loads(subprocess.check_output(['/usr/sbin/ip','-j','-4',*args],text=True))
def choose(routes, interfaces):
    private=[ipaddress.IPv4Network(x) for x in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16')]
    candidates=[]
    for route in routes:
        dev=route.get('dev','')
        if not dev.startswith(('eth','en','wlan','wl')): continue
        for interface in interfaces:
            if interface.get('ifname') != dev: continue
            for addr in interface.get('addr_info',[]):
                if addr.get('family')!='inet' or addr.get('scope')!='global': continue
                value=ipaddress.IPv4Interface(f"{addr['local']}/{addr['prefixlen']}")
                if not any(value.network.subnet_of(p) for p in private) or value.network.prefixlen<24 or value.network.prefixlen>30: continue
                candidates.append((route.get('metric',0),str(value.network),str(value.ip)))
    if not candidates: raise ValueError('Kein eindeutiges privates LAN (bis /24) gefunden.')
    best=sorted(set(candidates))
    if len(best)>1 and best[0][0]==best[1][0]: raise ValueError('Mehrere gleichwertige LAN-Adressen; keine automatische Freigabe.')
    return best[0][1:]
if __name__=='__main__':
    try: print(*choose(ip('route','show','default'),ip('addr','show')))
    except Exception as e: sys.exit(str(e))
