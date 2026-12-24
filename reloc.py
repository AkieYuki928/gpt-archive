"""Translate x64 ELF PC-relative addends to COFF for this freestanding launcher."""
import sys,subprocess,struct,re
from pathlib import Path
src,dst=sys.argv[1:]
data=bytearray(Path(dst).read_bytes())
def output(*args):return subprocess.check_output(args,text=True)
symbols={}
for line in output('objdump','-t',dst).splitlines():
    m=re.match(r'\[\s*(\d+)\].*? 0x([0-9a-f]+) (\S+)$',line)
    if m:symbols[m[3]]=(int(m[1]),int(m[2],16))
raw,rel=struct.unpack_from('<II',data,40)
count=struct.unpack_from('<H',data,52)[0]
refs={}
for line in output('readelf','-Wr',src).splitlines():
    parts=line.split()
    if len(parts)==7 and parts[2] in ('R_X86_64_PC32','R_X86_64_PLT32'):
        refs[int(parts[0],16)]=(parts[4],int(parts[5]+parts[6],16))
assert len(refs)==count
for i in range(count):
    pos=rel+i*10
    addr=struct.unpack_from('<I',data,pos)[0]
    name,add=refs[addr]
    sym,val=symbols[name]
    struct.pack_into('<IH',data,pos+4,sym,4)
    struct.pack_into('<i',data,raw+addr,add+4-val)
Path(dst).write_bytes(data)
