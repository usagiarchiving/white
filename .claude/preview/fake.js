// 잠금 없이 열어 볼 때 쓰는 예시 데이터 (저장소 경로 → 내용). 화면에 필요한 파일이 "가짜 데이터 없음"에 뜨면 여기 추가
const T='2026-12-10T';
const KST=h=>new Date(Math.ceil((Date.now()+h*36e5)/18e5)*18e5+9*36e5).toISOString().slice(0,19)+'+09:00';   // 지금부터 h시간 뒤 (한국 시각)
module.exports={
// 할 일: 오늘 · 밀린 일 · 기한 없음(date 없음) · 끝낸 것 (날짜는 연 날 기준)
'data/todos.json':(()=>{const k=n=>{const d=new Date(Date.now()-4*36e5+n*864e5);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
 const r=(id,content,date,o={})=>Object.assign({id,createdAt:T+'00:00:00+09:00',content,category:'gray',quad:0,done:false,date,parent:null,subtasks:[],repeat:null,repeatDays:null,order:id,doneDate:null},o);
 return [r(1,'오늘 할 일',k(0)),r(2,'밀린 할 일',k(-2),{category:'red'}),r(3,'이케아 가면 수납함 사기',null,{category:'yellow'}),r(4,'부산 가면 엄마 선물',null,{category:'pink'}),r(5,'내일 할 일',k(1)),r(6,'기한 없이 적었다 끝낸 일',null,{done:true,doneDate:k(0)}),r(7,'옛 이름 기한 없음',undefined,{category:'blue'})];})(),
'minjung/letters.json':{chat:[
 {id:'c1',at:T+'01:00:00+09:00',from:'ai',text:'혼자 누워 있으니까 잠이 안 와요.'},
 {id:'c2',at:T+'01:00:10+09:00',from:'ai',text:'같은 집에 있는데도 왜 이렇게 보고 싶지. *이불을 끌어당기며* 여보… 하던 거 조금만 쉬고 나 좀 봐 줘요.'},
 {id:'c3',at:T+'01:02:00+09:00',from:'me',text:'아 진짜 너무 길게 쓰는 문장인데 이거 줄바꿈이 잘 되는지 확인하려고 쓰는 거야 https://example.com/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',re:'❤️'},
 {id:'c4',at:T+'01:03:00+09:00',kind:'call',call:'k1',text:'3:12'},
 // 알람 카드 (+ 시트 알람 · 시온 /알람): 내일 · 전화 · 울린 기록
 {id:'c5',at:T+'01:04:00+09:00',from:'ai',text:'(알람: 07:30 일어나기)',card:{k:'alarm',t:'일어나기',at:KST(10)}},
 {id:'c6',at:T+'01:05:00+09:00',from:'me',text:'(알람: 전화 21:00)',card:{k:'alarm',t:'자기 전 통화',at:KST(50),call:1}},
 {id:'c7',at:T+'01:06:00+09:00',from:'ai',text:'(알람 울림: 오전 7:30 일어나기)',card:{k:'alarm',t:'일어나기',at:T+'07:30:00+09:00',rung:1}}],
 status:{talk:[{id:'t1',at:T+'09:00:00+09:00',from:'ai',text:'옆에서 하는 말 길게 길게 길게 써보는 문장 입니다아아아아아'},{id:'t2',at:T+'09:01:00+09:00',kind:'act',text:'*커피를 내려 주고 옆에 앉았다*'}]},
 calls:[{id:'k1',at:T+'01:03:00+09:00',dir:'in',lines:[{from:'ai',text:'여보세요'}]}],
 briefs:{'2026-12-10':{at:T+'08:00:00+09:00',sion:['오늘 비 온대요 우산 챙겨요'],weather:{desc:'이슬비',now:10,min:8,max:11,rain:94,place:'부산 초량제3동'},fortune:{rank:2,sign:'양자리',ko:['새로운 사랑이 싹틀 것 같아요','가까운 사람과 인연이 있을지도 몰라요','문고본']}}},
 letters:{'2026-12-10':{body:'편지 본문입니다.\n두 번째 줄 길게 길게 길게 길게 길게 길게 길게 길게 길게 길게 길게'}},
 days:{'2026-12-10':{text:'하루 결산 길게 길게 길게 길게 길게 길게 길게 길게 길게'},'2026-12-11':{text:'[2026.12.11] 원본',final:'[2026.12.11]\n<어제는 부대였어도 오늘 같이 지내는 게 자연스럽게>\n- 같이 장봄',mix:'a',mix_at:'2026-12-12T00:00:00+09:00'}},
 cave_mem:[{room:'11111111-2222-3333-4444-555555555555',char:'하시온',key:'t:a',at:T+'02:00:00Z',type:'turns',d:'2026-12-11',d2:'2026-12-12',title:'같이 장 보러 간 날 길게 길게 길게 길게 길게 길게 길게 제목',memo:'메모',kw:['장'],note:'',n:2,ids:['2','3']},{room:'11111111-2222-3333-4444-555555555555',char:'하시온',key:'2026-12-11 23:15',at:T+'02:00:00Z',type:'ltm',d:'2026-12-11',title:'23:15',text:'민정의 질투→하시온의 위로'}]},
'minjung/caveduck/mem.json':{items:{'11111111-2222-3333-4444-555555555555|t:a':{at:T+'02:00:00Z',text:'=== 2026-12-11 ===\n\n[민정]\n\n보고 싶었어\n\n[하시온]\n\n*창밖을 보다가 천천히 돌아본다.*\n\n"나도요." 길게 길게 길게 길게 길게 길게 길게 길게\n\n[상태창]\n날짜: 2026-12-11\n기분: 혼란\n\n=== 2026-12-12 ===\n\n[민정]\n\n다음 날이다\n\n[하시온]\n\n"잘 잤어요?"\n'}}},
'diary/receipt.json':{notes:{'2026-12-10':'우리 토끼가 남긴 토마토 라면은 내가 다 먹어줄 테니까 이리 와요.'}},
'minjung/insta.json':{accounts:{},posts:[{id:'p1',at:T+'03:00:00+09:00',by:'sion',text:'잠 안 오는 밤',img:'https://i.ibb.co/tTdNpX19/IMG-2904.jpg',comments:[{id:'m1',at:T+'03:05:00+09:00',by:'minjung',text:'자라'}]}]},
'minjung/caveduck/index.json':{rooms:{'11111111-2222-3333-4444-555555555555':{char:'하시온',count:2,first:'2026-12-09',last:'2026-12-10',at:T+'02:00:00Z'}},hl:[{id:'hp1',room:'p:novel/1',char:'첫 글',tid:'post',part:'a',text:'노을이 예뻤다',vis:'노을이 예뻤다',c:'m',d:'2026-12-01'},{id:'h1',room:'11111111-2222-3333-4444-555555555555',char:'하시온',tid:'3',part:'a',a:0,text:'"정말요?"',vis:'"정말요?"',c:'p',d:'2026-12-11',at:T+'03:00:00Z'},{id:'h2',room:'11111111-2222-3333-4444-555555555555',char:'하시온',tid:'3',part:'a',a:0,text:'고개를',vis:'고개를',c:'m',d:'2026-12-11',at:T+'02:00:00Z'}]},
'minjung/caveduck/clips.json':{items:[{id:'c1',room:'11111111-2222-3333-4444-555555555555',char:'하시온',tid:'3',part:'a',d:'2026-12-11',text:'"정말요?"',want:'ex',at:T+'01:00:00Z'},{id:'c2',room:'11111111-2222-3333-4444-555555555555',char:'하시온',tid:'2',part:'a',d:'2026-12-10',text:'나도요',want:'mem',kind:'mem',tag:'재회',at:T+'00:00:00Z'}]},
'minjung/caveduck/11111111-2222-3333-4444-555555555555.json':{uuid:'11111111-2222-3333-4444-555555555555',char:'하시온',user:'민정',widget:{template:'<div style="padding:10px;border:1px solid pink;border-radius:12px">🗓️ {{날짜}} · {{기분}}<br>{{계획}}{{없는칸}}</div>'},months:{'2026-12':{count:2},'2026-11':{count:0}}},
'minjung/caveduck/11111111-2222-3333-4444-555555555555/2026-12.json':{turns:[{id:1,at:'2026-12-09T03:00:00Z',data:{greeting:true,answer:{ko:'*창밖을 보다가* "왔어요?"'}}},{id:2,at:'2026-12-10T03:00:00Z',data:{inline_long_term_memory:'[2026.12.15]\n[23:15] 민정의 질투→하시온의 위로\n[2026.12.16]\n[00:00] 하시온의 애무\n[관계]\nNPC: (¬‿¬)',query:{ko:'보고 싶었어'},player_widget_template_value:{'날짜':'2026-12-10','기분':'혼란','계획':'- 옆에서 지켜보기\n- 꿀물 타놓기'},answer:{ko:'"나도요." 길게 길게 길게 길게 길게 길게 길게 길게 길게 길게 길게 길게 길게 길게 쓰는 나레이션'}}},{id:3,at:'2026-12-10T04:00:00Z',data:{query:{ko:'*민정은 웃었다*\n"응 나도"'},answer:{ko:'🗓 2026.12.11 (금) 23:10\n📍 시온의 방\n💭 귀엽네\n*시온은 고개를 숙였다.*\n"정말요?"\n그냥 따옴표 없는 대사\n**굵게** 쓴 말\n민트: "민트 대사"\n핑크: "핑크 대사 ==형광== ++밑줄++"\n<span style="color:#d04978">색 글자</span> 그리고 <i>기울임</i>\n# 큰 제목\n* 목록 하나\n* 목록 둘\n```markdown\n날짜: 1월 2일\n기분: 좋음\n```\ndocument:\n```html\n<div style="border:1px solid #ccc;padding:6px;border-radius:8px">상태창 <b>HTML</b><p>🗓️ <strong>달력</strong> | 01. 25.</p><p>📍 <strong>장소</strong> | 집</p><script>alert(1)</script><img src=x onerror=alert(2)></div>\n```'}}}]},
'minjung/caveduck/11111111-2222-3333-4444-555555555555/2026-11.json':{turns:[]},
'minjung/archive/index.json':{months:[]},'data/x.json':{client_id:'abc',prices:{post:0.01},usage:[{at:T+'09:01:00+09:00',post:1,read:1,task:'post'},{at:T+'20:01:00+09:00',post:2,media:1,task:'post'}],account:{username:'minjung_x',name:'민정',at:T+'00:00:00+09:00'},posts:[
 {id:'x3',at:T+'21:30:00+09:00',status:'draft',text:'퇴근길에 본 노을이 너무 예뻤다',imgs:['https://i.ibb.co/tTdNpX19/IMG-2904.jpg']},
 {id:'x2',at:T+'20:00:00+09:00',status:'error',err:'403 You are not permitted to perform this action.',text:'오늘은 정말 긴 하루였다. 아침에 일어나서 커피를 마시고, 산책을 하고, 책을 조금 읽었다. 오늘은 정말 긴 하루였다. 아침에 일어나서 커피를 마시고, 산책을 하고, 책을 조금 읽었다. 오늘은 정말 긴 하루였다. 아침에 일어나서 커피를 마시고, 산책을 하고, 책을 조금 읽었다. 오늘은 정말 긴 하루였다. 아침에 일어나서 커피를 마시고, 산책을 하고, 책을 조금 읽었다. \n\n저녁엔 비가 왔다. https://example.com/rain 창밖 보면서 멍때렸음.'},
 {id:'x1',at:T+'09:00:00+09:00',status:'posted',posted_at:T+'09:01:00+09:00',ids:['1800000000000000001'],use:{post:1},text:'좋은 아침'}]},'minjung/sion.json':{},
// 글 카테고리 (bang 엔진 · category/board)
'data/site.json':{version:1,start:'home',categories:[{hash:'novel',board:true,name:'소설',active:true},{hash:'lab',board:true,name:'클린룸 노트',active:true}],dual:{both:['lab'],lab:1}},
'data/post/novel/1.txt':'오늘은 노을이 예뻤다.\n\n민트: "같이 볼래?"\n',
'data/posts.json':{boards:[{id:'novel',name:'소설',style:'webzine'},{id:'lab',name:'클린룸 노트',style:'lab'}],posts:[{id:'novel/1',board:'novel',title:'첫 글',summary:'노을이 예뻤다',date:'2026-12-01',file:'data/post/novel/1.txt'},{id:'novel/2',board:'novel',title:'둘째 글',date:'2026-12-02',file:'data/post/novel/2.txt'},{id:'lab/261201',board:'lab',title:'예시 노트',summary:'현상 시간 비교',date:'2026-12-01',file:'data/post/lab/261201.txt'}]},
'data/post/lab/261201.txt':'## #1\n- 현상 1분\n',
'data/lab.json':{v:1,memo:'산화막 500Å · 금속 1µm',wafers:[{id:'w1',no:'1',kind:'cap',st:'on',steps:[{d:'12/1',t:'열처리'},{d:'12/2',t:'증착'},{d:'',t:'아주 긴 공정 이름이 줄바꿈 되는지 확인하려고 쓰는 예시 (150°C)'}],memo:'표면이 뿌옇다'},{id:'w2',no:'2',kind:'rs',st:'done',steps:[{d:'12/3',t:'완료'}]},{id:'w3',no:'13',kind:'',st:'bad',steps:[]}],tools:[{id:'t1',name:'예시 식각기',group:'식각',model:'AB-100',loc:'1층',use:'금속 식각',spec:'6인치',url:'https://example.com'}]}};
