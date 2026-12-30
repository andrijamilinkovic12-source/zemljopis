// Samo u zasebnom procesu lokalnih Playwright provera 52, 53 i 54.
const {chromium}=require('playwright');
const start=chromium.launch.bind(chromium);
chromium.launch=async options=>{
    const browser=await start(options);
    const newPage=browser.newPage.bind(browser);
    browser.newPage=async opts=>{
        const page=await newPage({...opts,offline:true,serviceWorkers:'block'});
        const cdp=await page.context().newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
        await page.addInitScript(()=>{
            Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
            Object.defineProperty(navigator,'deviceMemory',{value:2});
        });
        return page;
    };
    return browser;
};
