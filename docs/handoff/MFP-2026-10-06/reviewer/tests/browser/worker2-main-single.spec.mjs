import { root } from '../source-root.mjs';
const { expect, test } = await import(new URL('v3customer/node_modules/@playwright/test/index.mjs', root));
function fixture(optionalDefault = false, singleMax = 1) {
    return { revision: 'CHILD-UI-FIXTURE-R1', observedAt: '2026-10-05T16:00:00.000Z', categories: [{ categoryId: 'FOOD', name: 'Food', sortOrder: 1 }], products: [{
                productId: 'P1', categoryId: 'FOOD', name: 'Published Rice', description: 'Rice meal', available: true, publishedUnitPriceMinor: 10000, displayPriceLabel: 'HK$100.00', comboId: 'COMBO', optionGroups: [
                    { optionGroupId: 'SIZE', name: 'Size', selection: 'SINGLE', required: true, minSelections: 1, maxSelections: singleMax, defaultOptionIds: ['NORMAL'], options: [{ optionId: 'NORMAL', name: 'Normal', available: true, publishedAdjustmentMinor: 200 }, { optionId: 'ALT', name: 'Alternative', available: true, publishedAdjustmentMinor: 500 }, { optionId: 'PAUSED', name: 'Unavailable size', available: false, publishedAdjustmentMinor: 800 }] },
                    { optionGroupId: 'OPTIONAL', name: 'Extras', selection: 'MULTI', required: false, minSelections: 0, maxSelections: 2, defaultOptionIds: optionalDefault ? ['EXTRA'] : [], options: [{ optionId: 'EXTRA', name: 'Extra', available: true, publishedAdjustmentMinor: 100 }, { optionId: 'SECOND', name: 'Second Extra', available: true, publishedAdjustmentMinor: 200 }, { optionId: 'THIRD', name: 'Third Extra', available: true, publishedAdjustmentMinor: 300 }] },
                ],
            }], combos: [{ comboId: 'COMBO', name: 'Combo Pack', publishedBasePriceMinor: 4000, mainPoolId: 'MAIN', addonPoolIds: ['ADDON'] }], comboPools: [
            { poolId: 'MAIN', name: 'Main', kind: 'MAIN_COURSE', groups: [{ groupId: 'G', name: 'Main course', required: true, minSelections: 1, maxSelections: 1, subPools: [{ subPoolId: 'B', name: 'Band', publishedAdjustmentMinor: 100, choices: [{ choiceId: 'C', choiceType: 'PRODUCT', productId: 'P1', label: 'Published Rice', available: true, publishedAdjustmentMinor: 50 }] }] }] },
            { poolId: 'ADDON', name: 'Addon', kind: 'ADDON', addonKind: 'SNACK', groups: [{ groupId: 'G', name: 'Food choice', required: true, minSelections: 1, maxSelections: 1, subPools: [{ subPoolId: 'B', name: 'Band', publishedAdjustmentMinor: 300, choices: [{ choiceId: 'C', choiceType: 'PRODUCT', productId: 'P1', label: 'Published Rice', available: true, publishedAdjustmentMinor: 25 }] }] }] },
        ] };
}
async function openChild(page, optionalDefault = false, singleMax = 1) {
    const health = { pageErrors: [], console: [], posts: [] };
    page.on('pageerror', error => health.pageErrors.push(error.message));
    page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning')
        health.console.push({ text: message.text(), url: message.location().url }); });
    page.on('request', request => { if (request.method() === 'POST')
        health.posts.push(request.url()); });
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.addInitScript(menu => {
        window.__MFK_CUSTOMER_PRODUCT_PORT__ = { portId: 'MFK_CUSTOMER_PORT_V1', async readSnapshot() { return { observedAt: menu.observedAt, store: { storeId: 'MF01', storeName: 'Fixture Store', channelAvailable: true, observedAt: menu.observedAt }, menu, activeOrders: [], history: [] }; } };
    }, fixture(optionalDefault, singleMax));
    await page.goto('/#menu');
    await expect(page.locator('[data-customer-consumer]')).toHaveAttribute('data-customer-consumer', 'READY');
    await page.getByRole('button', { name: /Published Rice/ }).click();
    await expect(page.getByRole('heading', { name: 'Published Rice', exact: true })).toBeVisible();
    await page.getByRole('radio', { name: /Combo Pack/ }).click();
    await expect(page.locator('[data-customer-child-options]')).toHaveCount(0);
    await expect(page.locator('.sticky-action button')).toBeDisabled();
    await page.getByRole('group', { name: 'Food choice', exact: true }).getByRole('checkbox', { name: /Published Rice/ }).click();
    const child = page.getByRole('region', { name: '加配選項：Addon / Food choice / Published Rice', exact: true });
    await expect(child).toBeVisible();
    await expect(child.getByRole('radio', { name: /Normal/ })).toHaveAttribute('aria-checked', 'true');
    await expect(child.getByRole('radio', { name: /Unavailable size/ })).toBeDisabled();
    return { child, main: page.getByRole('region', { name: '主餐：Published Rice', exact: true }), health };
}
async function checkHealth(page, health) {
    expect(page.url()).toMatch(/127\.0\.0\.1:\d+\/#(?:product|menu|jar)/);
    await expect(page).toHaveTitle('磨飯｜Customer V3 Long Home Preview');
    await expect(page.locator('.app-screen')).toBeVisible();
    await expect(page.locator('vite-error-overlay')).toHaveCount(0);
    expect(health.pageErrors).toEqual([]);
    expect(health.posts).toEqual([]);
    // The synthetic fixture intentionally aborts the existing external header artwork.
    const blockedArtwork = 'https://cdn.creativeclaw.co/u/6ad84d58/images/6c117fc9-a78a-44ab-a781-aa94fad1f34c.png';
    const expectedAbort = (entry) => entry.url === blockedArtwork && entry.text === 'Failed to load resource: net::ERR_FAILED';
    expect(health.console.filter(entry => !expectedAbort(entry))).toEqual([]);
    await test.info().attach('console-health', { body: JSON.stringify({ pageErrors: health.pageErrors, intentionallyBlockedArtwork: health.console.filter(expectedAbort) }), contentType: 'application/json' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
async function showOptions(region) {
    // Leave room for the existing fixed header and shrinking product hero.
    await region.evaluate(element => window.scrollTo({ top: scrollY + element.getBoundingClientRect().top - 220, behavior: 'instant' }));
}
test('main SINGLE with published maximum two replaces its choice while MULTI retains two independent options', async ({ page }) => {
    const { main, child, health } = await openChild(page, false, 2);
    const normal = main.getByRole('radio', { name: /Normal/ });
    await normal.click();
    await normal.click();
    await expect(normal).toHaveAttribute('aria-checked', 'true');
    await main.getByRole('radio', { name: /Alternative/ }).click();
    await expect(normal).toHaveAttribute('aria-checked', 'false');
    await expect(main.getByRole('radio', { name: /Alternative/ })).toHaveAttribute('aria-checked', 'true');
    await expect(child.getByRole('radio', { name: /Normal/ })).toHaveAttribute('aria-checked', 'true');
    const extras = main.getByRole('group', { name: 'Extras', exact: true });
    await extras.getByRole('checkbox', { name: /Extra HK\$1/ }).click();
    await extras.getByRole('checkbox', { name: /Second Extra/ }).click();
    await extras.getByRole('checkbox', { name: /Third Extra/ }).click();
    await expect(extras.getByRole('checkbox', { name: /Extra HK\$1/ })).toHaveAttribute('aria-checked', 'true');
    await expect(extras.getByRole('checkbox', { name: /Second Extra/ })).toHaveAttribute('aria-checked', 'true');
    await expect(extras.getByRole('checkbox', { name: /Third Extra/ })).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('.sticky-action button')).toBeEnabled();
    await expect(page.locator('.sticky-action')).toContainText('HK$54.75');
    await page.locator('.sticky-action button').click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('mfk:customer:workspace:v1')).cart[0]);
    expect(saved.combo.selections[0].optionSelections).toEqual([{ optionSetId: 'SIZE', optionIds: ['ALT'] }, { optionSetId: 'OPTIONAL', optionIds: ['EXTRA', 'SECOND'] }]);
    expect(saved.combo.selections[1].optionSelections[0].optionIds).toEqual(['NORMAL']);
    await checkHealth(page, health);
});
