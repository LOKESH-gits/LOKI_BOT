const { chromium } = require('playwright');
const U='http://localhost:3111/app.html#/';
(async () => {
  const b = await chromium.launch(); const errs = [];
  const step = async (n, f) => { try { const r = await f(); console.log('OK  ', n, r ?? ''); } catch (e) { console.log('FAIL', n, e.message.split('\n')[0]); } };
  const ctx = await b.newContext({ viewport: { width: 1360, height: 860 }, colorScheme: 'dark' }); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(U+'career'); await p.waitForTimeout(600);
  await step('career resume', async () => { await p.fill('#rt', 'Experienced Python developer. Built REST APIs with Flask and SQL. Led a team of 4 and improved performance by 40%.'); await p.click('button:has-text("Generate"), button:has-text("Analy"), button.primary'); await p.waitForFunction(() => /\/\s?100|score/i.test(document.body.innerText) , null, {timeout: 8000}); return 'result'; });
  await p.screenshot({ path: '/tmp/f_career.png' });
  await step('quiz scoring', async () => { await p.goto(U+'quiz'); await p.waitForTimeout(500); await p.fill('#qt', 'JavaScript'); await p.click('#qGo'); await p.waitForSelector('.opt', {timeout: 8000});
    for (let i=0;i<5;i++){ await p.click('.opt'); await p.waitForTimeout(120); if (await p.$('#next')) await p.click('#next'); await p.waitForTimeout(120); }
    await p.click('#submit'); await p.waitForTimeout(500); const ok = await p.$('.modal button.primary, dialog button.primary'); if (ok) await ok.click(); await p.waitForTimeout(900); return (await p.innerText('main')).slice(0,100).replace(/\n/g,' '); });
  await p.screenshot({ path: '/tmp/f_quiz.png' });
  for (const f of ['t.docx','t.pdf']) await step('upload '+f, async () => { await p.goto(U+'docs'); await p.waitForTimeout(500); await p.setInputFiles('#file', '/tmp/'+f); await p.waitForFunction(() => /Words\s*\d+|couldn|error/i.test(document.querySelector('#dOut')?.innerText||document.body.innerText), null, {timeout: 10000}); return (await p.innerText('#dOut')).slice(0,90).replace(/\n/g,' '); });
  await step('doc Q&A', async () => { await p.fill('#dq','What is a hash table?'); await p.click('#dqGo'); await p.waitForTimeout(1200); return (await p.innerText('#dAns')).slice(0,80).replace(/\n/g,' '); });
  await step('theme persist', async () => { await p.goto(U+'dashboard'); await p.waitForTimeout(600); await p.click('#profBtn'); await p.click('[data-theme-cycle]'); const t1 = await p.evaluate(() => document.documentElement.dataset.theme); await p.reload(); await p.waitForTimeout(800); return t1 + ' -> ' + await p.evaluate(() => document.documentElement.dataset.theme); });
  await step('workspace note', async () => { await p.goto(U+'workspace'); await p.waitForTimeout(500); await p.click('#addN, #addN2'); await p.waitForTimeout(400); const t = await p.$('#nt'); if (t) await t.fill('My note title'); const nb = await p.$('#nb'); if (nb) await nb.fill('body text'); await p.click('#saveq, .modal .primary, dialog .primary'); await p.waitForTimeout(600); return /My note title/.test(await p.innerText('main')) ? 'note saved' : 'not found'; });
  // mobile
  const m = await (await b.newContext({ viewport: { width: 390, height: 800 }, colorScheme: 'dark' })).newPage(); m.on('pageerror', e => errs.push('M '+e.message));
  for (const r of ['dashboard','chat','quiz','docs','career']) await step('mobile overflow '+r, async () => { await m.goto(U+r); await m.waitForTimeout(900); const w = await m.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); if (w[0] > w[1]) throw new Error('overflow '+w); return ''; });
  await step('mobile drawer', async () => { await m.goto(U+'dashboard'); await m.waitForTimeout(800); await m.click('#menuBtn'); await m.waitForTimeout(500); await m.screenshot({ path: '/tmp/m_drawer.png' }); return ''; });
  await m.goto('http://localhost:3111/'); await m.waitForTimeout(1200); await m.click('#burger'); await m.waitForTimeout(500); await m.screenshot({ path: '/tmp/m_landing.png' });
  console.log('landing mobile overflow', await m.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  console.log('ERRORS:', errs.join('\n') || 'none');
  await b.close();
})();
