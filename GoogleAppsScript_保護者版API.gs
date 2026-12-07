/** 保護者版コピー専用。記録の読み出しAPIは公開しない。 */
const PARENTS_SHEET_ID = '1mvyWp_CxPcO4_QRbY8bqiXoEWW5XxMpp9ApaH4XdzvM';
const PARENTS_RECORD_HEADERS = ['participant_id','record_id','recipe_id','料理名','野菜名','日付','子どもの調理参加','子どもの摂取量','portion','状態','change_version','event_id','更新日時','野菜重量(g/人)','推定摂取量(g)','算出方法'];

function parentsSpreadsheet_() {
  return SpreadsheetApp.openById(PARENTS_SHEET_ID);
}

function parentsRowsApi_(ss,name) {
  const sheet=ss.getSheetByName(name);
  if(!sheet)throw new Error(name+' シートがありません');
  const values=sheet.getDataRange().getDisplayValues();
  const headers=(values.shift()||[]).map(v=>String(v).trim());
  return values.filter(row=>row.some(v=>String(v).trim())).map(row=>{
    const result={};headers.forEach((key,i)=>{if(key)result[key]=row[i]||''});return result;
  });
}

function parentsGuideData_(ss) {
  if(!ss.getSheetByName('アプリの使い方'))return [];
  const fields=['guide_id','表示順','タイトル','本文','画像URLまたはファイル名','画像説明'];
  const seen=new Set();
  return parentsRowsApi_(ss,'アプリの使い方').filter(row=>{
    const id=String(row.guide_id||'').trim();
    if(String(row['公開状態']||'').trim()!=='公開'||!(/^[A-Z][A-Z0-9_]{0,39}$/).test(id)||seen.has(id)||!String(row['タイトル']||'').trim())return false;
    seen.add(id);return true;
  }).slice(0,100).map(row=>Object.fromEntries(fields.map(key=>[key,key==='表示順'?(Number(row[key])||0):String(row[key]||'').trim()]))).sort((a,b)=>a['表示順']-b['表示順']);
}

function parentsFaqData_(ss) {
 if(!ss.getSheetByName('Q＆A'))return [];
 return parentsRowsApi_(ss,'Q＆A').filter(r=>String(r['公開状態']||'').trim()==='公開'&&String(r['質問']||'').trim()&&String(r['回答']||'').trim()).map(r=>({'表示順':Number(r['表示順'])||0,'分類':String(r['分類']||'その他').trim()||'その他','質問':String(r['質問']).trim(),'回答':String(r['回答']).trim()})).sort((a,b)=>a['表示順']-b['表示順']);
}

function parentsPublicData_() {
  const ss=parentsSpreadsheet_();
  const vegetables=parentsRowsApi_(ss,'野菜情報');
  const byId={};
  vegetables.forEach(v=>{
    const id=String(v.vegetable_id||'').trim();
    if(!/^V\d{2}$/.test(id)||byId[id])throw new Error('野菜情報のIDを確認してください');
    const sentence=String(v['栄養学的特徴']||'').trim();
    if(!sentence)throw new Error(id+' の栄養学的特徴が未入力です');
    byId[id]=sentence;
  });
  const fields=['recipe_id','vegetable_id','season_id','季節','野菜名','表示順','料理名','何人分','調理時間(分)','調理ポイント','子どもへの一言','アレルギー注意','加熱','包丁','調理法','大人と一緒に行う工程','工程写真ファイル名','工程写真URL','工程写真表示','工程写真説明','完成写真URL','エネルギー(kcal)','カルシウム(mg)','鉄(mg)','ビタミンC(mg)','食物繊維(g)','野菜重量(g)'];
  for(let i=1;i<=8;i++)fields.push('材料'+i,'分量'+i);
  for(let i=1;i<=6;i++)fields.push('作り方'+i);
  const recipes=parentsRowsApi_(ss,'レシピ入力').filter(r=>String(r['公開状態']).trim()==='公開').map(row=>{
    const r={};fields.forEach(k=>{if(k in row)r[k]=row[k]});
    r['完成写真ファイル名']=row['完成写真確認状態']==='確認済み'?(row['完成写真ファイル名']||''):'';
    r['栄養学的特徴']=byId[r.vegetable_id]||'';
    if(!r['栄養学的特徴'])throw new Error('野菜情報とレシピの対応を確認してください');
    return r;
  });
  const ids=Array.from({length:30},(_,i)=>'R'+String(i+1).padStart(2,'0'));
  if(recipes.length!==30||ids.some(id=>recipes.filter(r=>r.recipe_id===id).length!==1))throw new Error('公開レシピR01〜R30を確認してください');
  const noticeSheet=ss.getSheetByName('お知らせ');
  let notices=[];
  if(noticeSheet){
    const rows=parentsRowsApi_(ss,'お知らせ');
    notices=rows.filter(r=>r.notice_id&&(!('公開状態' in r)||String(r['公開状態']).trim()==='公開')).map(r=>({notice_id:r.notice_id,'タイトル':r['タイトル']||'','本文':r['本文']||'','更新日':r['更新日']||''}));
  }
  return {ok:true,app:'parents-v1',study:typeof studyPublicConfig_==='function'?studyPublicConfig_():{enabled:false},schema_version:1,recipes,notices,usage_guide:parentsGuideData_(ss),faq:parentsFaqData_(ss),lessons:[],quizzes:[],counts:{recipes:recipes.length,notices:notices.length,lessons:0,quizzes:0},updatedAt:new Date().toISOString()};
}

function parentsJson_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try{return parentsJson_(parentsPublicData_());}
  catch(error){return parentsJson_({ok:false,error:'公開データを確認できません。管理者にお問い合わせください。'});}
}

function parentsValidateRecord_(event) {
  if(!event||event.app_version!=='parents-v1')throw new Error('invalid_app');
  if(!['record_created','record_updated','record_deleted'].includes(event.type))throw new Error('invalid_type');
  if(!/^P-[A-Za-z0-9-]{8,100}$/.test(event.participant_id||''))throw new Error('invalid_participant');
  if(!/^E-[A-Za-z0-9-]{8,100}$/.test(event.event_id||'')||!/^E-[A-Za-z0-9-]{8,100}$/.test(event.record_id||'')||event.id!==event.record_id)throw new Error('invalid_id');
  if(!/^(R(0[1-9]|[12][0-9]|30)|SS\d{2,4})$/.test(event.recipe_id||''))throw new Error('invalid_recipe');
  if(!['together','helped','none'].includes(event.participation))throw new Error('invalid_participation');
  if(typeof event.portion!=='number'||![0,0.25,0.5,0.75,1].includes(event.portion))throw new Error('invalid_portion');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(event.date||''))throw new Error('invalid_date');
  const date=new Date(event.date+'T12:00:00Z');
  if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==event.date)throw new Error('invalid_date');
  const version=event.change_version===undefined?event.ts:event.change_version;
  if(!Number.isSafeInteger(version)||version<1||version>Date.now()+86400000)throw new Error('invalid_version');
  return version;
}

function parentsRecordSheet_(ss,name) {
  let sheet=ss.getSheetByName(name);
  if(!sheet){sheet=ss.insertSheet(name);sheet.getRange(1,1,1,PARENTS_RECORD_HEADERS.length).setValues([PARENTS_RECORD_HEADERS]);sheet.setFrozenRows(1);}
  let headers=sheet.getRange(1,1,1,PARENTS_RECORD_HEADERS.length).getDisplayValues()[0];
  if(headers.slice(0,13).join('\t')===PARENTS_RECORD_HEADERS.slice(0,13).join('\t')&&headers.slice(13).every(x=>!x)){sheet.getRange(1,14,1,3).setValues([PARENTS_RECORD_HEADERS.slice(13)]);headers=PARENTS_RECORD_HEADERS.slice();}
  if(headers.join('\t')!==PARENTS_RECORD_HEADERS.join('\t'))throw new Error('record_schema_mismatch');
  return sheet;
}

function parentsSafeCell_(value) {
  const text=String(value||'');return /^[=+\-@]/.test(text)?"'"+text:text;
}

function parentsSaveRecord_(event) {
  const version=parentsValidateRecord_(event);
  const ss=parentsSpreadsheet_();
  // 接続試験は通常記録へ混在させない。公開APIからシート名は指定できない。
  const name=event.participant_id.startsWith('P-TEST-')?'保護者記録_接続テスト':'保護者記録';
  const sheet=parentsRecordSheet_(ss,name);
  const values=sheet.getLastRow()>1?sheet.getRange(2,1,sheet.getLastRow()-1,PARENTS_RECORD_HEADERS.length).getValues():[];
  const index=values.findIndex(r=>String(r[0])===event.participant_id&&String(r[1])===event.record_id);
  const old=index>=0?values[index]:null;
  if(old&&String(old[11])===event.event_id)return {ok:true,event_id:event.event_id,duplicate:true};
  if(old&&Number(old[10])>=version)return {ok:true,event_id:event.event_id,stale:true};
  let recipe=parentsPublicData_().recipes.find(r=>r.recipe_id===event.recipe_id);
  if(/^SS/.test(event.recipe_id)){const p=studyParticipant_(event);if(!p.values[7])throw Error('spring_gate');recipe=studySpringRecipes_(ss).find(r=>r.recipe_id===event.recipe_id);}
  if(!recipe)throw new Error('unknown_recipe');
  const participation={together:'一緒に作った',helped:'一部を手伝った',none:'参加していない'}[event.participation];
  const portion={1:'全部',0.75:'3/4',0.5:'半分',0.25:'1/4',0:'食べなかった'}[event.portion];
  const weight=Number(recipe['野菜重量(g)'])/(Number(recipe['何人分'])||1),estimated=Number.isFinite(weight)&&weight>0?Math.round(weight*event.portion*10)/10:'';
  const row=[event.participant_id,event.record_id,event.recipe_id,parentsSafeCell_(recipe['料理名']),parentsSafeCell_(recipe['野菜名']),event.date,participation,portion,event.portion,event.type==='record_deleted'?'削除済み':'有効',version,event.event_id,new Date().toISOString(),Number.isFinite(weight)&&weight>0?weight:'',estimated,'1人分の野菜重量×摂取割合'];
  // 削除済み行は再送による復活を防ぐため残す。利用画面・公開APIには出さない。
  const range=sheet.getRange(index>=0?index+2:sheet.getLastRow()+1,1,1,row.length);
  range.setNumberFormats([row.map((v,i)=>[8,10].includes(i)?'0.##':'@')]);
  range.setValues([row]);
  SpreadsheetApp.flush();
  return {ok:true,event_id:event.event_id};
}

function parentsValidateProfile_(event) {
  if(!event||event.app_version!=='parents-v1'||!['profile_registered','profile_removed'].includes(event.type))throw new Error('invalid_profile');
  if(!/^P-[A-Za-z0-9-]{8,100}$/.test(event.participant_id||'')||!/^E-[A-Za-z0-9-]{8,100}$/.test(event.event_id||''))throw new Error('invalid_id');
  if(!Number.isSafeInteger(event.change_version)||event.change_version<1||event.change_version>Date.now()+86400000)throw new Error('invalid_version');
  if(event.type==='profile_registered'&&(event.consent!==true||typeof event.email!=='string'||event.email.length>254||! /^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(event.email)))throw new Error('invalid_email');
}

function parentsSaveProfile_(event) {
  parentsValidateProfile_(event);
  const ss=parentsSpreadsheet_(),name=event.participant_id.startsWith('P-TEST-')?'照合用登録_接続テスト':'照合用登録';
  const headers=['participant_id','email','状態','change_version','event_id','更新日時','利用目的'];
  let sheet=ss.getSheetByName(name);
  if(!sheet){sheet=ss.insertSheet(name);sheet.getRange(1,1,1,headers.length).setValues([headers]);sheet.setFrozenRows(1);}
  if(sheet.getRange(1,1,1,headers.length).getDisplayValues()[0].join('\t')!==headers.join('\t'))throw new Error('profile_schema');
  const rows=sheet.getLastRow()>1?sheet.getRange(2,1,sheet.getLastRow()-1,headers.length).getValues():[],index=rows.findIndex(r=>String(r[0])===event.participant_id),old=index>=0?rows[index]:null;
  if(old&&String(old[4])===event.event_id)return {ok:true,event_id:event.event_id,duplicate:true};
  if(old&&Number(old[3])>=event.change_version)return {ok:true,event_id:event.event_id,stale:true};
  const removed=event.type==='profile_removed';
  const row=[event.participant_id,removed?'':parentsSafeCell_(event.email.trim().toLowerCase()),removed?'解除済み':'登録中',event.change_version,event.event_id,new Date().toISOString(),'アンケートと利用記録の照合'];
  const range=sheet.getRange(index>=0?index+2:sheet.getLastRow()+1,1,1,row.length);
  range.setNumberFormats([row.map((v,i)=>i===3?'0':'@')]);range.setValues([row]);SpreadsheetApp.flush();
  return {ok:true,event_id:event.event_id};
}

function doPost(e) {
  let lock;
  try{
    const text=e&&e.postData&&e.postData.contents;
    if(typeof text!=='string'||text.length>8000)throw new Error('invalid_body');
    const event=JSON.parse(text);
    if(typeof studyHandle_==='function'&&String(event.type).startsWith('study_')){if(['study_enroll','study_recovery_request','study_recovery_complete','study_email_update'].includes(event.type)){lock=LockService.getScriptLock();lock.waitLock(30000);}try{return parentsJson_(studyHandle_(event));}catch(error){const message=String(error.message||'');return parentsJson_({ok:false,error:/^(研究|この|登録|本人|アプリ|リンク|メール|未対応|参加者|復帰|アンケート)/.test(message)?message:'処理を完了できませんでした。管理者にお問い合わせください。'});}}
    if(typeof studySettings_==='function'){const config=studySettings_();if(!studyOn_(config.enabled)||!studyOn_(config.consent_approved))throw Error('study_closed');const participant=studyParticipant_(event);if(!participant.values[5])throw Error('study_gate');}
    if(event.type==='activity_batch'){parentsActivityEvents_(event);lock=LockService.getScriptLock();lock.waitLock(30000);return parentsJson_(parentsSaveActivity_(event));}
    const profile=['profile_registered','profile_removed'].includes(event.type);
    if(profile)parentsValidateProfile_(event);else parentsValidateRecord_(event);
    lock=LockService.getScriptLock();lock.waitLock(30000);
    return parentsJson_(profile?parentsSaveProfile_(event):parentsSaveRecord_(event));
  }catch(error){return parentsJson_({ok:false,error:'記録を保存できませんでした。端末内の記録は残っています。'});}
  finally{if(lock&&lock.hasLock())lock.releaseLock();}
}

function testParentsPublicData() {
  const data=parentsPublicData_();
  console.log('保護者版公開データ: レシピ '+data.recipes.length+'件、栄養文 '+new Set(data.recipes.map(r=>r.vegetable_id)).size+'野菜');
}

const PARENTS_ACTIVITY_HEADERS=['participant_id','study_id','event_id','server_timestamp','client_timestamp','date','grade','band','event_type','recipe_id','veg','recipe','lesson_id','lesson_title','question_id','selected_answer','correct_answer','correct','score','total','milestone','content_version','app_version','previous_grade','new_grade','season_id','portion_fraction','portion_label','vegetable_weight_g','estimated_vegetable_intake_g'];
function parentsActivityEvents_(event){
 if(event.app_version!=='parents-v1'||!Array.isArray(event.events)||!event.events.length||event.events.length>10)throw Error('invalid_activity_batch');
 const allowed=['app_open','page_view','recipe_open','lesson_open','quiz_start','quiz_answer','quiz_complete','record_created','record_updated','record_deleted'];
 const ids=new Set();return event.events.map(e=>{
  if(e.participant_id!==event.participant_id||!/^E-[A-Za-z0-9-]{8,100}$/.test(e.event_id||'')||ids.has(e.event_id)||!allowed.includes(e.event_type)||!Number.isSafeInteger(e.client_timestamp)||e.client_timestamp<1||e.client_timestamp>Date.now()+86400000)throw Error('invalid_activity');ids.add(e.event_id);
  const clean={participant_id:event.participant_id,event_id:e.event_id,event_type:e.event_type,client_timestamp:e.client_timestamp};
  for(const k of ['recipe_id','season_id','veg','recipe','lesson_id','lesson_title','question_id','selected_answer','correct_answer','correct','score','total','milestone'])if(e[k]!==undefined){if(!['string','number','boolean'].includes(typeof e[k])||String(e[k]).length>200)throw Error('invalid_activity_field');clean[k]=e[k];}
  return clean;
 });
}
function parentsAppendActivity_(ss,name,events){
 let sh=ss.getSheetByName(name);if(!sh){sh=ss.insertSheet(name);sh.getRange(1,1,1,PARENTS_ACTIVITY_HEADERS.length).setValues([PARENTS_ACTIVITY_HEADERS]);sh.setFrozenRows(1);}
 if(sh.getRange(1,1,1,30).getDisplayValues()[0].join('\t')!==PARENTS_ACTIVITY_HEADERS.join('\t'))throw Error('activity_schema_mismatch');
 const seen=new Set(sh.getLastRow()>1?sh.getRange(2,3,sh.getLastRow()-1,1).getDisplayValues().flat():[]),now=new Date().toISOString(),rows=[];
 for(const e of events){if(seen.has(e.event_id))continue;seen.add(e.event_id);const values={...e,study_id:'breakfast-2026',server_timestamp:now,client_timestamp:new Date(e.client_timestamp).toISOString(),date:Utilities.formatDate(new Date(e.client_timestamp),'Asia/Tokyo','yyyy-MM-dd'),content_version:'activity-v1',app_version:'parents-v1'};rows.push(PARENTS_ACTIVITY_HEADERS.map(k=>values[k]===undefined?'':parentsSafeCell_(String(values[k]))));}
 if(rows.length){const range=sh.getRange(sh.getLastRow()+1,1,rows.length,30);range.setNumberFormat('@');range.setValues(rows);SpreadsheetApp.flush();}
 return {ok:true,accepted_event_ids:events.map(e=>e.event_id),appended:rows.length};
}
function parentsSaveActivity_(event){return parentsAppendActivity_(parentsSpreadsheet_(),event.participant_id.startsWith('P-TEST-')?'行動ログ_接続テスト':'行動ログ',parentsActivityEvents_(event));}
function testParentsActivityLogging(){
 const event={app_version:'parents-v1',participant_id:'P-TEST-ACTIVITY-CHECK',events:[{participant_id:'P-TEST-ACTIVITY-CHECK',event_id:'E-'+Utilities.getUuid(),event_type:'recipe_open',recipe_id:'R01',client_timestamp:Date.now()}]},ss=parentsSpreadsheet_(),events=parentsActivityEvents_(event),first=parentsAppendActivity_(ss,'行動ログ_接続テスト',events),second=parentsAppendActivity_(ss,'行動ログ_接続テスト',events);
 if(first.appended!==1||second.appended!==0)throw Error('activity_test_failed');console.log('PASS：接続テスト専用シートへの保存1件・再送時の重複0件。参加者データは変更していません。');
}
