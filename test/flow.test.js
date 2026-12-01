import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{hmac} from '../src/worker.js';
import {database} from '../scripts/database.js';
test('fluxo completo: reserva, webhook, ingresso privado, check-in único e reembolso',async()=>{
 const db=database();const env={DB:db,SALES_ENABLED:'true',MP_ACCESS_TOKEN:'test',MP_WEBHOOK_SECRET:'webhook-secret',MP_ENV:'test',ADMIN_PASSWORD:'admin-password',SESSION_SECRET:'session-secret',APP_URL:'https://test.example',LOCAL_QR:async()=>'<svg></svg>'};
 db.sqlite.exec("UPDATE events SET demo=0; UPDATE lots SET capacity=2 WHERE id='raiz';");
 const originalFetch=globalThis.fetch;let payment;
 globalThis.fetch=async(url,opts)=>{
  if(String(url).endsWith('/v1/orders')){const p=JSON.parse(opts.body);assert.equal(p.items[0].unit_price,'60.00');assert.equal(p.total_amount,'120.00');payment={id:'ORDTST12345',type:'online',external_reference:p.external_reference,total_amount:'120.00',currency:'BRL',status:'processed',status_detail:'accredited'};return Response.json({id:payment.id,checkout_url:'https://www.mercadopago.com.br/checkout/test'});}
  if(String(url).includes('/v1/orders/'))return Response.json(payment);
  throw new Error('Unexpected fetch '+url);
 };
 const request=(path,method='GET',data,headers={})=>new Request(env.APP_URL+path,{method,headers:{Origin:env.APP_URL,'Content-Type':'application/json',...headers},...(data?{body:JSON.stringify(data)}:{})});
 try{
  let response=await worker.fetch(request('/api/checkout','POST',{lotId:'raiz',quantity:2,name:'Pessoa Teste',email:'pessoa@example.com',price:1}),env);
  assert.equal(response.status,201);const result=await response.json();assert.equal(result.checkout_url,'https://www.mercadopago.com.br/checkout/test');
  const [id,token]=new URL(result.order_url).hash.slice(1).split('/');
  response=await worker.fetch(request('/api/orders/'+id),env);assert.equal(response.status,404);
  response=await worker.fetch(request('/api/events'),env);const events=await response.json();assert.equal(events.events[0].lots[0].remaining,0);assert.equal(events.events[0].lots[1].active,true);
  const headers={Authorization:'Bearer '+token};response=await worker.fetch(request('/api/orders/'+id,'GET',null,headers),env);assert.equal((await response.json()).tickets.length,0);
  const ts='1742505638683',requestId='req-1',signature=await hmac(env.MP_WEBHOOK_SECRET,`id:ordtst12345;request-id:${requestId};ts:${ts};`);
  const notify=()=>worker.fetch(request('/api/webhooks/mercadopago?data.id=ORDTST12345','POST',{type:'order',data:{id:'ORDTST12345'}},{'x-signature':`ts=${ts},v1=${signature}`,'x-request-id':requestId}),env);
  assert.equal((await notify()).status,200);assert.equal((await notify()).status,200);
  response=await worker.fetch(request('/api/orders/'+id,'GET',null,headers),env);const order=await response.json();assert.equal(order.status,'paid');assert.equal(order.tickets.length,2);
  response=await worker.fetch(request('/api/orders/'+id+'/qr/'+order.tickets[0].code,'GET',null,headers),env);assert.equal(response.status,200);assert.equal(response.headers.get('Content-Type'),'image/svg+xml');
  response=await worker.fetch(request('/api/admin/login','POST',{password:env.ADMIN_PASSWORD}),env);assert.equal(response.status,200);const cookie=response.headers.get('Set-Cookie').split(';')[0];
  response=await worker.fetch(request('/api/admin/checkin','POST',{code:order.tickets[0].code},{Cookie:cookie}),env);assert.equal(response.status,200);
  response=await worker.fetch(request('/api/admin/checkin','POST',{code:order.tickets[0].code},{Cookie:cookie}),env);assert.equal(response.status,409);
  payment.status='refunded';assert.equal((await notify()).status,200);
  response=await worker.fetch(request('/api/admin/checkin','POST',{code:order.tickets[1].code},{Cookie:cookie}),env);assert.equal(response.status,409);
 }finally{globalThis.fetch=originalFetch;db.sqlite.close();}
});
test('evento demonstrativo nunca permite pagamento mesmo com vendas ativadas',async()=>{
 const env={DB:database(),SALES_ENABLED:'true',MP_ACCESS_TOKEN:'x',MP_WEBHOOK_SECRET:'x',SESSION_SECRET:'x'};
 const r=await worker.fetch(new Request('https://test.example/api/checkout',{method:'POST',headers:{Origin:'https://test.example'},body:JSON.stringify({lotId:'raiz',quantity:1,name:'Pessoa Teste',email:'teste@example.com'})}),env);assert.equal(r.status,403);env.DB.sqlite.close();
});

test('checkout privado exige login e mantém o público fechado',async()=>{
 const DB=database();
 const env={DB,MP_ENV:'test',SALES_ENABLED:'false',ADMIN_PASSWORD:'test-password',SESSION_SECRET:'test-secret',MP_ACCESS_TOKEN:'test-token',MP_WEBHOOK_SECRET:'test-webhook'};
 const origin='https://test.example';
 const post=(path,data,headers={})=>new Request(origin+path,{method:'POST',headers:{Origin:origin,...headers},body:JSON.stringify(data)});
 const input={lotId:'raiz',quantity:1,name:'Pessoa Teste',email:'teste@example.com'};
 const originalFetch=globalThis.fetch;
 globalThis.fetch=async()=>Response.json({id:'ORDTST1234',checkout_url:'https://www.mercadopago.com.br/checkout/test'});
 try{
  assert.equal((await worker.fetch(post('/api/checkout',input),env)).status,503);
  assert.equal((await worker.fetch(post('/api/admin/test-checkout',input),env)).status,401);
  const login=await worker.fetch(post('/api/admin/login',{password:env.ADMIN_PASSWORD}),env);
  const Cookie=login.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await worker.fetch(post('/api/admin/test-checkout',input,{Cookie}),{...env,MP_ENV:'production'})).status,409);
  const result=await worker.fetch(post('/api/admin/test-checkout',input,{Cookie}),env);
  assert.equal(result.status,201);
  assert.equal((await result.json()).checkout_url,'https://www.mercadopago.com.br/checkout/test');
 }finally{globalThis.fetch=originalFetch;DB.sqlite.close();}
});
