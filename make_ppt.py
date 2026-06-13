from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_AUTO_SIZE
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.enum.dml import MSO_THEME_COLOR
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION, XL_LABEL_POSITION
import os, math

OUT='output/2026年春节昆明市旅游人口增长分析报告_图文PPT.pptx'
IMG_DIR='extracted_images'

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)

# Theme colors
GREEN = RGBColor(24, 128, 105)
DARK = RGBColor(28, 45, 52)
TEAL = RGBColor(32, 166, 145)
ORANGE = RGBColor(238, 129, 45)
YELLOW = RGBColor(246, 188, 68)
LIGHT = RGBColor(244, 249, 247)
MINT = RGBColor(223, 244, 237)
GRAY = RGBColor(96, 112, 120)
WHITE = RGBColor(255,255,255)
RED = RGBColor(210, 72, 62)
BLUE = RGBColor(74, 144, 226)

font_cn = 'PingFang SC'
font_alt = 'Microsoft YaHei'

# helpers
def add_bg(slide, color=LIGHT):
    rect=slide.shapes.add_shape(MSO_SHAPE.RECTANGLE,0,0,prs.slide_width,prs.slide_height)
    rect.fill.solid(); rect.fill.fore_color.rgb=color
    rect.line.fill.background()
    return rect

def add_title(slide, title, subtitle=None, dark=False):
    c = WHITE if dark else DARK
    tx=slide.shapes.add_textbox(Inches(0.65), Inches(0.42), Inches(9.9), Inches(0.55))
    p=tx.text_frame.paragraphs[0]
    p.text=title; p.font.name=font_cn; p.font.size=Pt(26); p.font.bold=True; p.font.color.rgb=c
    if subtitle:
        st=slide.shapes.add_textbox(Inches(0.68), Inches(0.98), Inches(8.8), Inches(0.28))
        p=st.text_frame.paragraphs[0]
        p.text=subtitle; p.font.name=font_cn; p.font.size=Pt(9.5); p.font.color.rgb=(MINT if dark else GRAY)
    # accent line
    line=slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.66), Inches(1.28), Inches(1.2), Inches(0.06))
    line.fill.solid(); line.fill.fore_color.rgb=ORANGE
    line.line.fill.background()

def add_footer(slide, idx):
    tb=slide.shapes.add_textbox(Inches(10.7), Inches(7.05), Inches(2.0), Inches(0.22))
    p=tb.text_frame.paragraphs[0]
    p.text=f"昆明春节旅游人口分析  |  {idx:02d}"
    p.font.name=font_cn; p.font.size=Pt(8); p.font.color.rgb=GRAY; p.alignment=PP_ALIGN.RIGHT

def rounded_box(slide, x,y,w,h, color=WHITE, line=None, radius=True, shadow=False):
    shape=slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE if radius else MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    shape.fill.solid(); shape.fill.fore_color.rgb=color
    if line:
        shape.line.color.rgb=line; shape.line.width=Pt(1)
    else:
        shape.line.fill.background()
    if shadow:
        shape.shadow.inherit=False; shape.shadow.visible=True; shape.shadow.blur_radius=Pt(6); shape.shadow.distance=Pt(2); shape.shadow.transparency=0.75
    return shape

def add_text(slide, text, x,y,w,h, size=14, color=DARK, bold=False, align=PP_ALIGN.LEFT, valign=None, line_spacing=None):
    tb=slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf=tb.text_frame; tf.clear(); tf.word_wrap=True; tf.auto_size=MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE
    p=tf.paragraphs[0]; p.text=text; p.font.name=font_cn; p.font.size=Pt(size); p.font.color.rgb=color; p.font.bold=bold; p.alignment=align
    if line_spacing: p.line_spacing=line_spacing
    return tb

def add_metric_card(slide, x,y,w,h, label, value, note, color):
    rounded_box(slide,x,y,w,h,WHITE,line=RGBColor(219,234,229),shadow=True)
    add_text(slide,label,x+0.18,y+0.18,w-0.36,0.22,9.5,GRAY)
    add_text(slide,value,x+0.18,y+0.46,w-0.36,0.46,24,color,True)
    add_text(slide,note,x+0.18,y+0.98,w-0.36,0.26,8.5,GRAY)

def add_pill(slide, x,y,w,text,color=TEAL):
    r=rounded_box(slide,x,y,w,0.35,color)
    add_text(slide,text,x+0.05,y+0.08,w-0.1,0.16,8.8,WHITE,True,PP_ALIGN.CENTER)
    return r

def add_image_card(slide, path, x,y,w,h, caption=None):
    rounded_box(slide,x,y,w,h,WHITE,line=RGBColor(220,232,228),shadow=True)
    slide.shapes.add_picture(path, Inches(x+0.12), Inches(y+0.12), width=Inches(w-0.24), height=Inches(h-0.42 if caption else h-0.24))
    if caption:
        add_text(slide,caption,x+0.18,y+h-0.28,w-0.36,0.18,8.5,GRAY,False,PP_ALIGN.CENTER)

# Slide 1 cover
s=prs.slides.add_slide(prs.slide_layouts[6]); add_bg(s, GREEN)
# decorative circles
for (x,y,w,c,t) in [(9.7,-0.4,3.8,TEAL,0),(10.8,4.7,2.5,ORANGE,0),(0.3,5.6,1.7,YELLOW,0)]:
    sh=s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(y), Inches(w), Inches(w))
    sh.fill.solid(); sh.fill.fore_color.rgb=c; sh.fill.transparency=25
    sh.line.fill.background()
add_text(s,'2026 年春节昆明市旅游人口\n增长分析报告',0.75,1.35,7.3,1.35,32,WHITE,True)
add_text(s,'基于公开统计数据的图文对比研究 · PPT 汇报版',0.82,2.85,6.2,0.35,15,MINT)
add_pill(s,0.82,3.55,1.55,'1779.67 万人次',ORANGE)
add_pill(s,2.55,3.55,1.25,'同比 +16.06%',TEAL)
add_pill(s,3.98,3.55,1.45,'9 天春节假期',YELLOW)
# use fig 1 on cover
img0=os.path.join(IMG_DIR,'img-000.jpg')
if os.path.exists(img0): add_image_card(s,img0,7.45,1.35,4.8,3.15,'核心结论速览')
add_text(s,'数据来源：昆明市文化和旅游局等公开信息；原始 PDF 报告',0.82,6.55,6.5,0.25,9.5,MINT)

# Slide2 executive summary
s=prs.slides.add_slide(prs.slide_layouts[6]); add_bg(s); add_title(s,'核心发现：高基数上的“再跃升”','2026 年春节昆明游客规模刷新近三年高点')
add_metric_card(s,0.75,1.65,2.55,1.45,'游客接待总量','1779.67','万人次，近三年最高',GREEN)
add_metric_card(s,3.55,1.65,2.55,1.45,'官方同比增速','16.06%','春节客流持续升温',ORANGE)
add_metric_card(s,6.35,1.65,2.55,1.45,'较 2025 年增量','+315.30','万人次，客流显著扩容',TEAL)
add_metric_card(s,9.15,1.65,2.55,1.45,'日均接待量','197.74','万人次/日，服务压力提升',RED)
# insight blocks
ins=[('总量创新高','2024—2026 年春节游客接待量由 1368.41 万增至 1779.67 万人次，三年累计增加约 411.26 万。'),('增长再加速','2025 年温和增长后，2026 年在假期延长与文旅供给叠加下实现高位跃升。'),('治理要求更高','日均客流、住宿价格、核心区交通和景区预约需要同步扩容与精细化调度。')]
for i,(h,b) in enumerate(ins):
    y=3.55+i*0.82
    rounded_box(s,0.9,y,10.95,0.58,WHITE,line=RGBColor(222,235,231))
    add_text(s,h,1.15,y+0.13,1.45,0.18,11,GREEN,True)
    add_text(s,b,2.55,y+0.12,8.8,0.2,10,DARK)
add_footer(s,2)

# Slide3 data口径
s=prs.slides.add_slide(prs.slide_layouts[6]); add_bg(s); add_title(s,'研究背景与数据口径','春节假期是观察城市文旅吸引力与公共服务承载力的重要窗口')
# left narrative
rounded_box(s,0.75,1.55,5.65,4.9,WHITE,line=RGBColor(220,232,228),shadow=True)
add_text(s,'为什么看春节？',1.05,1.9,2.8,0.3,18,GREEN,True)
bullets=['春节集中体现旅游需求释放、交通承载与消费活跃度。','昆明具备“春城”气候、云南集散中心和城市休闲资源优势。','报告沿用公开信息口径，对 2024—2026 年春节游客规模进行对比。']
y=2.55
for b in bullets:
    add_text(s,'●',1.1,y,0.2,0.2,12,ORANGE,True)
    add_text(s,b,1.38,y-0.02,4.45,0.38,11.5,DARK)
    y+=0.72
# right timeline/table
rounded_box(s,6.85,1.55,5.55,4.9,WHITE,line=RGBColor(220,232,228),shadow=True)
add_text(s,'数据口径',7.18,1.9,2.5,0.3,18,GREEN,True)
rows=[('2024','约 8 天','1368.41 万人次','32.93%'),('2025','约 8 天','1464.37 万人次','7.01%'),('2026','9 天','1779.67 万人次','16.06%')]
headers=['年份','假期','游客接待','同比']
for j,h in enumerate(headers): add_text(s,h,7.1+j*1.22,2.55,1.1,0.2,9.5,GRAY,True,PP_ALIGN.CENTER)
for i,row in enumerate(rows):
    y=2.95+i*0.75
    fill=MINT if i==2 else RGBColor(248,251,250)
    rounded_box(s,7.0,y,4.95,0.5,fill,line=RGBColor(225,235,231),radius=True)
    for j,val in enumerate(row): add_text(s,val,7.1+j*1.22,y+0.14,1.1,0.15,9.5,(GREEN if i==2 else DARK), i==2, PP_ALIGN.CENTER)
add_text(s,'注：2026 年假期为 2 月 14 日至 2 月 22 日，共 9 天。',7.12,5.55,4.8,0.25,8.5,GRAY)
add_footer(s,3)

# Slide4 trend chart
s=prs.slides.add_slide(prs.slide_layouts[6]); add_bg(s); add_title(s,'近三年游客规模变化','总量持续上升，2026 年成为新的高位拐点')
chart_data=CategoryChartData(); chart_data.categories=['2024','2025','2026']; chart_data.add_series('游客/万人次',[1368.41,1464.37,1779.67])
chart=s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.85), Inches(1.55), Inches(6.2), Inches(4.55), chart_data).chart
chart.has_legend=False; chart.value_axis.has_major_gridlines=True; chart.value_axis.minimum_scale=0; chart.value_axis.maximum_scale=2000
plot=chart.plots[0]; plot.has_data_labels=True; plot.data_labels.number_format='0.00'; plot.data_labels.position=XL_LABEL_POSITION.OUTSIDE_END
chart.series[0].format.fill.solid(); chart.series[0].format.fill.fore_color.rgb=GREEN
# right image trend from pdf
img1=os.path.join(IMG_DIR,'img-001.jpg')
if os.path.exists(img1): add_image_card(s,img1,7.45,1.55,4.85,3.35,'原报告图 2：游客规模与同比增速趋势图')
rounded_box(s,7.45,5.25,4.85,0.9,MINT,line=RGBColor(201,228,219))
add_text(s,'解读',7.72,5.43,0.55,0.18,10,GREEN,True)
add_text(s,'2026 年不仅总量创新高，而且在较高基数上实现两位数同比增长，显示节庆旅游需求与产品供给同步放大。',8.28,5.35,3.55,0.32,9.2,DARK)
add_footer(s,4)

# Slide5 increment and daily pressure
s=prs.slides.add_slide(prs.slide_layouts[6]); add_bg(s); add_title(s,'增量对比与增长特征','相对 2025 年新增约 315.30 万人次，日均压力同步提升')
chart_data=CategoryChartData(); chart_data.categories=['相对2025','相对2024']; chart_data.add_series('新增游客/万人次',[315.30,411.26])
chart=s.shapes.add_chart(XL_CHART_TYPE.BAR_CLUSTERED, Inches(0.85), Inches(1.7), Inches(5.4), Inches(3.2), chart_data).chart
chart.has_legend=False; chart.value_axis.minimum_scale=0; chart.value_axis.maximum_scale=460
plot=chart.plots[0]; plot.has_data_labels=True; plot.data_labels.number_format='0.00'; plot.data_labels.position=XL_LABEL_POSITION.OUTSIDE_END
chart.series[0].format.fill.solid(); chart.series[0].format.fill.fore_color.rgb=ORANGE
# daily cards
add_metric_card(s,0.95,5.25,2.6,1.1,'2025 日均','约 183.05','万人次/日',TEAL)
add_metric_card(s,3.85,5.25,2.6,1.1,'2026 日均','约 197.74','万人次/日',GREEN)
img2=os.path.join(IMG_DIR,'img-002.jpg')
if os.path.exists(img2): add_image_card(s,img2,7.1,1.55,5.0,3.25,'原报告图 3：2026 年相对往年游客增量对比')
rounded_box(s,7.1,5.1,5.0,1.15,WHITE,line=RGBColor(222,235,231),shadow=True)
add_text(s,'关键含义',7.38,5.32,1.1,0.2,11,GREEN,True)
add_text(s,'日均接待量较 2025 年增加约 14.69 万人次/日，意味着交通、住宿、景区预约与公共服务需同步扩容。',8.35,5.24,3.25,0.42,9.3,DARK)
add_footer(s,5)

# Slide6 drivers
s=prs.slides.add_slide(prs.slide_layouts[6]); add_bg(s); add_title(s,'增长驱动因素分析','时间红利、产品供给、气候优势与交通枢纽共同作用')
# 4 driver cards
cards=[('假期延长','9 天假期增强中远程游客与云南多点联游可行性。','⏱',ORANGE),('文旅融合','城市漫游、夜间消费、非遗民俗、花卉市集等形成组合产品。','✦',TEAL),('气候优势','冬春气候温和，“春城”品牌具备避寒度假差异化。','☀',YELLOW),('枢纽联动','作为云南门户，承接目的地游客与省内深度游中转功能。','➜',GREEN)]
for i,(h,b,ic,c) in enumerate(cards):
    x=0.85+(i%2)*3.1; y=1.65+(i//2)*1.55
    rounded_box(s,x,y,2.75,1.22,WHITE,line=RGBColor(220,232,228),shadow=True)
    add_text(s,ic,x+0.18,y+0.23,0.45,0.35,20,c,True,PP_ALIGN.CENTER)
    add_text(s,h,x+0.72,y+0.18,1.75,0.22,12,GREEN,True)
    add_text(s,b,x+0.72,y+0.5,1.75,0.45,8.8,DARK)
img3=os.path.join(IMG_DIR,'img-003.jpg')
if os.path.exists(img3): add_image_card(s,img3,7.25,1.45,4.85,3.65,'原报告图 4：增长驱动因素贡献结构示意')
rounded_box(s,0.85,5.2,11.25,0.85,MINT,line=RGBColor(201,228,219))
add_text(s,'结论',1.12,5.45,0.7,0.18,11,GREEN,True)
add_text(s,'2026 年客流跃升并非单纯自然恢复，而是“假期时长 × 目的地营销 × 产品供给 × 区域联动”的叠加效应。',1.85,5.38,9.4,0.28,11,DARK)
add_footer(s,6)

# Slide7 mechanism
s=prs.slides.add_slide(prs.slide_layouts[6]); add_bg(s); add_title(s,'增长传导机制','需求释放推动旅游链条同步升温，服务保障决定口碑反馈')
# flow diagram
steps=[('需求释放','游客出游意愿集中释放'),('供给响应','景区/商圈/酒店/餐饮升温'),('支撑保障','交通、预约、价格与投诉处置'),('品牌反馈','口碑积累与复游动力')]
for i,(h,b) in enumerate(steps):
    x=0.85+i*3.0
    rounded_box(s,x,1.75,2.35,1.05,WHITE,line=RGBColor(220,232,228),shadow=True)
    add_text(s,h,x+0.18,1.95,2.0,0.18,12,GREEN,True,PP_ALIGN.CENTER)
    add_text(s,b,x+0.22,2.25,1.9,0.25,8.7,GRAY,False,PP_ALIGN.CENTER)
    if i<3:
        line=s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x+2.35), Inches(2.28), Inches(x+2.85), Inches(2.28))
        line.line.color.rgb=ORANGE; line.line.width=Pt(2)
        tri=s.shapes.add_shape(MSO_SHAPE.RIGHT_TRIANGLE, Inches(x+2.75), Inches(2.18), Inches(0.16), Inches(0.2))
        tri.fill.solid(); tri.fill.fore_color.rgb=ORANGE; tri.line.fill.background()
img4=os.path.join(IMG_DIR,'img-004.jpg')
if os.path.exists(img4): add_image_card(s,img4,0.95,3.35,5.4,2.8,'原报告图 5：旅游人口增长传导路径图')
rounded_box(s,7.0,3.4,4.95,2.65,WHITE,line=RGBColor(220,232,228),shadow=True)
add_text(s,'高峰客流下的治理重点',7.3,3.7,3.0,0.25,14,GREEN,True)
rows=[('景区','排队与拥堵','预约分流'),('交通','核心区拥堵','接驳诱导'),('住宿','价格波动','价格监测'),('口碑','负面扩散','快处闭环')]
for j,h in enumerate(['环节','压力','措施']): add_text(s,h,7.35+j*1.45,4.2,1.1,0.2,9,GRAY,True,PP_ALIGN.CENTER)
for i,row in enumerate(rows):
    y=4.55+i*0.36
    for j,val in enumerate(row): add_text(s,val,7.35+j*1.45,y,1.1,0.18,8.8,DARK,False,PP_ALIGN.CENTER)
add_footer(s,7)

# Slide8 pressure/governance dashboard
s=prs.slides.add_slide(prs.slide_layouts[6]); add_bg(s); add_title(s,'承载压力与治理措施','从“流量增长”转向“体验稳定”和“口碑沉淀”')
items=[('景区预约分流','分时预约、热门景区容量预警、临时动线优化',GREEN),('交通接驳诱导','核心区停车诱导、公交接驳、机场/高铁联动信息',TEAL),('住宿价格监测','重点商圈与景区周边价格监测，异常波动快速处置',ORANGE),('投诉舆情闭环','游客投诉快处、线上舆情监测、服务补救与公开反馈',RED)]
for i,(h,b,c) in enumerate(items):
    x=0.8+(i%2)*6.05; y=1.65+(i//2)*1.8
    rounded_box(s,x,y,5.35,1.25,WHITE,line=RGBColor(220,232,228),shadow=True)
    # icon circle
    circle=s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x+0.22), Inches(y+0.25), Inches(0.55), Inches(0.55))
    circle.fill.solid(); circle.fill.fore_color.rgb=c; circle.line.fill.background()
    add_text(s,str(i+1),x+0.22,y+0.38,0.55,0.18,12,WHITE,True,PP_ALIGN.CENTER)
    add_text(s,h,x+0.95,y+0.24,2.3,0.22,13,GREEN,True)
    add_text(s,b,x+0.95,y+0.6,3.85,0.35,9.5,DARK)
rounded_box(s,0.9,5.55,11.4,0.72,MINT,line=RGBColor(201,228,219))
add_text(s,'治理目标：在春节高峰流量中保持“可进入、可游览、可消费、可反馈”的稳定体验。',1.2,5.78,10.8,0.18,12,DARK,True,PP_ALIGN.CENTER)
add_footer(s,8)

# Slide9 recommendations
s=prs.slides.add_slide(prs.slide_layouts[6]); add_bg(s); add_title(s,'结论与建议','将春节流量转化为全年稳定口碑与复游动力')
recs=[('深化文旅融合','围绕花卉、民俗、夜游、康养、亲子研学打造系列化产品。'),('建设假日数据看板','联动景区预约、交通流量、酒店入住、投诉舆情等信息。'),('完善公共服务与监管','强化价格监管、交通组织、游客咨询与投诉闭环。'),('放大品牌资产','持续强化“春城”气候与休闲度假心智，提升淡旺季转化。')]
for i,(h,b) in enumerate(recs):
    y=1.55+i*1.1
    rounded_box(s,1.0,y,11.0,0.78,WHITE,line=RGBColor(220,232,228),shadow=True)
    add_text(s,f'{i+1}',1.2,y+0.22,0.35,0.2,14,ORANGE,True,PP_ALIGN.CENTER)
    add_text(s,h,1.75,y+0.18,2.1,0.2,13,GREEN,True)
    add_text(s,b,3.75,y+0.17,7.45,0.25,10.5,DARK)
# final statement
rounded_box(s,1.05,6.05,10.9,0.52,GREEN)
add_text(s,'2026 年春节昆明旅游呈现“总量创新高、增速再抬升、结构更复合、治理要求更高”的特征。',1.32,6.22,10.3,0.14,11,WHITE,True,PP_ALIGN.CENTER)
add_footer(s,9)

# Slide10 references
s=prs.slides.add_slide(prs.slide_layouts[6]); add_bg(s, DARK); add_title(s,'数据来源与参考资料','',dark=True)
rounded_box(s,1.1,1.7,11.0,3.9,RGBColor(36,58,66),line=RGBColor(70,100,104))
refs=['[1] 昆明市文化和旅游局：2026 年春节假期昆明市旅游接待情况。','[2] 云南网：昆明春节旅游数据分析。','[3] 原始文档：2026 年春节昆明市旅游人口增长分析报告。','[4] 本 PPT 基于上传 PDF 提取的数据、表格与图示重新组织呈现。']
for i,r in enumerate(refs):
    add_text(s,r,1.55,2.05+i*0.62,9.8,0.22,12,MINT)
add_text(s,'THANKS',1.55,5.95,2.2,0.35,22,ORANGE,True)
add_text(s,'汇报结束 · 欢迎交流',3.55,6.08,3.2,0.22,12,WHITE)
# Save
prs.save(OUT)
print(OUT)
