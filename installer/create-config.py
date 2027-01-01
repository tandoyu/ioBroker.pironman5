"""Create fresh defaults only; import the manufacturer's pure configuration helper."""
import json,sys,os
from pathlib import Path
from pironman5.utils import build_effective_config
p=Path(sys.argv[1])
config=build_effective_config({'system': {'enable_history':False,'oled_brightness':35,'oled_pages':['mix'],'oled_sleep_timeout':0}})
assert config['system']['enable_history'] is False
assert config['system']['oled_brightness']==35
# Exclusive create; don't overwrite any existing config.
fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o640)
with os.fdopen(fd,'w') as f:
    json.dump(config,f,indent=4)
    f.write('\n')
print('Hersteller-Grundkonfiguration erstellt:',p)
