#!/usr/bin/env python3
"""Build the DSH same-origin, on-demand GB2312 level-1 reading face. No network."""
import argparse, hashlib, io, pathlib, re
from fontTools import subset
from fontTools.ttLib import TTFont
ap=argparse.ArgumentParser(description=__doc__); ap.add_argument('ttc'); ap.add_argument('--check',action='store_true'); a=ap.parse_args()
ttc=pathlib.Path(a.ttc); root=pathlib.Path(__file__).resolve().parents[2]
expected='5d9c31a059600193c9d7968a998bde886ccdc77e934006ad243b41794c496a7d'
if hashlib.sha256(ttc.read_bytes()).hexdigest()!=expected: raise SystemExit('The documented official Noto CJK Serif 2.003 Regular TTC is required.')
f=TTFont(ttc,fontNumber=2,recalcTimestamp=False)
assert f['name'].getDebugName(6)=='NotoSerifCJKsc-Regular'
# GB/T 2312 level 1: 区位 16-55; the final five positions are unassigned.
common=set()
for a1 in range(0xb0,0xd8):
    for a2 in range(0xa1,0xff):
        try: common.add(ord(bytes((a1,a2)).decode('gb2312')))
        except UnicodeDecodeError: pass
assert len(common)==3755
punct='　，。；：？！“”‘’、·…《》〈〉「」『』【】（）—–　￥％＃＆０１２３４５６７８９'
opts=subset.Options();opts.desubroutinize=True;opts.hinting=False
opts.layout_features=['kern','liga','locl'];opts.name_IDs=[0,1,2,3,4,5,6,7,8,9,11,13,14,16,17]
s=subset.Subsetter(options=opts);s.populate(unicodes=common|set(range(32,127))|set(map(ord,punct)));s.subset(f)
names={1:'RememLife Folio Text',2:'Regular',3:'RememLife:FolioText:1',4:'RememLife Folio Text Regular',6:'RememLifeFolioText-Regular',16:'RememLife Folio Text',17:'Regular'}
for n in f['name'].names:
    if n.nameID in names: n.string=names[n.nameID].encode(n.getEncoding())
cff=f['CFF '].cff;cff.fontNames[0]=names[6]
top=cff.topDictIndex[0];top.FullName=names[4];top.FamilyName=names[1]
for i,d in enumerate(top.FDArray): d.FontName=names[6]+'-FD'+str(i)
assert common<=f.getBestCmap().keys()
f.flavor='woff2'; b=io.BytesIO(); f.save(b); raw=b.getvalue()
assert len(raw)<1_500_000
rev=hashlib.sha1(raw).hexdigest()[:12]; name='folio-text-'+rev+'.woff2'; path=root/'lib'/'assets'/name
js=root/'lib'/'client.js'; old=js.read_text(encoding='utf8'); new,n=re.subn(r'(plugins/dsh-rememlife/assets/)folio-text-[0-9a-f]{12}\.woff2',lambda m:m[1]+name,old); assert n==1
if a.check:
    if not path.exists() or path.read_bytes()!=raw or old!=new:raise SystemExit('output differs')
else:
    path.parent.mkdir(exist_ok=True);path.write_bytes(raw);js.write_text(new,encoding='utf8')
print('WOFF2',name,'bytes:',len(raw),'cmap:',len(f.getBestCmap()),'SHA256:',hashlib.sha256(raw).hexdigest())
