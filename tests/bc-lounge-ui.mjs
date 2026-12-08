import assert from "node:assert/strict";
import { createServer } from "vite";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const mock = `let me={id:'me',name:'김테스트',store_id:'a',store_name:'올리브영N 성수',cohort:7,level:2,intro:'',interests:'',message:'',avatar_path:null,published:false,updated_at:null};let other={...me,id:'other',name:'이동료',store_id:'b',store_name:'컬러 그라운드 홍대',intro:'함께 배워요',published:true,welcome_count:0,first_published_at:new Date().toISOString()};let comments=[];export default {rpc:async(name,args)=>{let data=null;if(name==='bv_lounge_organization')data=[{id:'a',name:'올리브영N 성수',members:[{...me,has_profile:me.published,is_store_leader:true,role_title:'교육 담당',responsibilities:'신규 BC 교육과 서비스 코칭'}]},{id:'b',name:'컬러 그라운드 홍대',members:[{...other,has_profile:true,is_store_leader:true,role_title:'조직문화 담당',responsibilities:'동료 소통과 환영 프로그램 운영'}]},{id:'operations',name:'운영진',members:[{...other,has_profile:true,is_store_leader:true,role_title:'조직문화 담당',responsibilities:'동료 소통과 환영 프로그램 운영'}]}];if(name==='bv_lounge_me')data={...me};if(name==='bv_lounge_directory')data=[other,...(me.published?[{...me,mine:true,welcome_count:0}]:[])];if(name==='bv_lounge_save'){me={...me,intro:args.p_intro,interests:args.p_interests,message:args.p_message,published:args.p_published,updated_at:new Date().toISOString()};data={...me};}if(name==='bv_lounge_comments')data=[...comments];if(name==='bv_lounge_comment_save')comments.push({id:'comment',name:me.name,store_name:me.store_name,content:args.p_content,mine:true,created_at:new Date().toISOString()});if(name==='bv_lounge_comment_delete')comments=[];if(name==='bv_lounge_welcome')other={...other,welcomed:!other.welcomed,welcome_count:other.welcomed?0:1};return {data,error:null};},storage:{from:()=>({download:async()=>({error:true})})}};`;
const root = process.cwd();
const server = await createServer({
  root,
  configFile: false,
  server: { host: "127.0.0.1", port: 5188 },
  plugins: [
    {
      name: "fixture",
      enforce: "pre",
      resolveId(id) {
        if (/\/api\/supabase(?:\.js)?$/.test(id)) return "\0mock";
        if (/\/contexts\/AuthContext(?:\.jsx)?$/.test(id)) return "\0auth";
        if (id === "/lounge-entry.jsx") return "\0entry";
      },
      load(id) {
        if (id === "\0mock") return mock;
        if (id === "\0auth")
          return "export const useAuth=()=>({canReplyOfficial:true});";
        if (id === "\0entry")
          return `import React from 'react';import {createRoot} from 'react-dom/client';import Lounge from '${root}/src/components/lounge/BCLounge.jsx';createRoot(document.getElementById('root')).render(React.createElement(Lounge));`;
      },
      configureServer(s) {
        s.middlewares.use((req, res, next) => {
          if (req.url === "/lounge-test") {
            res.setHeader("Content-Type", "text/html");
            res.end(
              '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/></head><body style="background:#f6f8fc;margin:24px;font-family:Arial"><div id="root"></div><script type="module" src="/lounge-entry.jsx"></script></body></html>',
            );
          } else next();
        });
      },
    },
  ],
});
await server.listen();
let browser;
if (process.env.SERVE_ONLY) {
  console.log("Fixture: http://127.0.0.1:5188/lounge-test");
  await new Promise(() => {});
}
try {
  browser = await chromium.launch({
    headless: true,
    channel: process.env.CHROME_CHANNEL || undefined,
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:5188/lounge-test");
  await page.getByRole("heading", { name: "이동료" }).waitFor();
  await page.getByRole("button", { name: /BC 소개 · 인사/ }).click();
  await page.getByRole("button", { name: "내 소개 작성", exact: true }).click();
  await page.getByLabel("한 줄 소개").fill("새로운 동료와 함께해요");
  await page.getByLabel("사진과 개인 소개를").check();
  await page.getByRole("button", { name: "소개 공개하고 저장" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "내 소개가 공개" })
    .waitFor();
  assert.equal(await page.locator(".bcl-card").count(), 2);
  await page.getByLabel("이름 검색").fill("이동료");
  assert.equal(await page.locator(".bcl-card").count(), 1);
  await page.getByRole("button", { name: /소개 보기/ }).click();
  await page.getByRole("button", { name: /환영해요/ }).click();
  await page.getByRole("button", { name: /환영했어요 · 1/ }).waitFor();
  await page.getByLabel("김테스트 이름으로 인사하기").fill("반가워요!");
  await page.getByRole("button", { name: "인사 남기기" }).click();
  await page
    .locator(".bcl-comments article")
    .filter({ hasText: "반가워요!" })
    .waitFor();
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "삭제", exact: true }).click();
  await page.getByText("첫 인사를 남겨보세요.").waitFor();
  await page.getByRole("button", { name: "전체 구성원" }).click();
  await page.getByLabel("이름 검색").fill("");
  await page.screenshot({ path: "/tmp/bc-lounge-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "/tmp/bc-lounge-mobile.png", fullPage: true });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: publish consent, name filtering, welcome toggle, real-name comment/delete, mobile no horizontal overflow",
  );
} finally {
  if (browser) await browser.close();
  await server.close();
}
