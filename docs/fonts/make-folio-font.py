#!/usr/bin/env python3
"""Rebuild the small offline brand/title face. No download, user input or runtime dependency."""
import argparse, hashlib, io, pathlib, re
from fontTools import subset
from fontTools.ttLib import TTFont

AP = argparse.ArgumentParser(description=__doc__)
AP.add_argument('ttc', help='NotoSerifCJK-Bold.ttc (Noto CJK Serif 2.003)')
AP.add_argument('--check', action='store_true')
A = AP.parse_args()
root = pathlib.Path(__file__).resolve().parents[2]
ttc = pathlib.Path(A.ttc)
expected = '1505ee3b9c0890fae6302ee0e9c6fd74d690f4a55a6ace1d9944f3f6352d622d'
if hashlib.sha256(ttc.read_bytes()).hexdigest() != expected:
    raise SystemExit('Unexpected TTC; pass the documented 2.003 source, not the user’s system font.')
font = TTFont(ttc, fontNumber=2, recalcTimestamp=False)
assert font['name'].getDebugName(6) == 'NotoSerifCJKsc-Bold'
# This whitelist is project copy only. Never grow it from people, titles, or journal text.
titles = """我的生活档案 打开我的生活档案 日记 时间线 人物 关系 画像 回忆
找回一段往事 开始回忆 写下生活里的一页 浏览与记录 档案整理 最近的记录
从这里开始 翻阅日记 继续阅读 我的手记 首页 扉页 收藏 关于 设置 外观
最近写下 写进回忆 片刻 留下这一刻 还没有记下的回忆 慢慢翻阅你的档案
书页 纸上 页边的伙伴 让记忆留下来 生活手札 日常 小记 一卷 本地 笔记
目录 卷首 篇章 春夏秋冬 甲乙丙丁 年月日 周星期一二三四五六七八九十
重新发现 生活剪影 往日片段 打开一篇日记 今日 本周 那些人和事 往来"""
punct = '　，。；：？！“”‘’、·…《》〈〉「」『』【】（）—–　'
points = set(range(32, 127)) | {ord(x) for x in titles + punct if not x.isspace()}
options = subset.Options()
options.desubroutinize = True; options.hinting = False
options.layout_features = ['kern','liga','locl']
options.name_IDs = [0,1,2,3,4,5,6,7,8,9,11,13,14,16,17]
options.recalc_timestamp = False
sub = subset.Subsetter(options=options); sub.populate(unicodes=points); sub.subset(font)
# Keep original author/license metadata, but give the derived font distinctly new names.
names = {1:'RememLife Folio Display',2:'Bold',3:'RememLife:FolioDisplay:1',4:'RememLife Folio Display Bold',
         6:'RememLifeFolioDisplay-Bold',16:'RememLife Folio Display',17:'Bold'}
for n in font['name'].names:
    if n.nameID in names: n.string = names[n.nameID].encode(n.getEncoding())
cff = font['CFF '].cff; cff.fontNames[0] = names[6]
top = cff.topDictIndex[0]; top.FullName=names[4]; top.FamilyName=names[1]
for i,d in enumerate(top.FDArray): d.FontName = names[6]+'-FD'+str(i)
font.flavor='woff2'
buf=io.BytesIO(); font.save(buf); binary=buf.getvalue()
assert len(binary) < 64000, 'keep static interface face modest'
rev=hashlib.sha1(binary).hexdigest()[:12]; name='folio-display-'+rev+'.woff2'
asset=root/'lib'/'assets'/name
path=root/'lib'/'client.js'; old=path.read_text(encoding='utf8')
new,count=re.subn(r'(plugins/dsh-rememlife/assets/)folio-display-[0-9a-f]{12}\.woff2',lambda m:m[1]+name,old)
assert count == 1, 'font URL not found exactly once'
if A.check:
    if old!=new or not asset.exists() or asset.read_bytes()!=binary: raise SystemExit('font differs (use documented toolchain)')
else:
    asset.parent.mkdir(exist_ok=True);asset.write_bytes(binary);path.write_text(new,encoding='utf8')
print('WOFF2 bytes:',len(binary),'cmap points:',len(font.getBestCmap()),'SHA-256:',hashlib.sha256(binary).hexdigest())
