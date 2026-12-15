"""Run against the local Vite server with Python Playwright and Chromium."""
import os
from urllib.parse import parse_qs, urlencode, urlsplit
from playwright.sync_api import expect, sync_playwright

URL = os.environ.get('PLANNER_URL', 'http://127.0.0.1:5173/')
ENDPOINTS = {'a': '-16.60723,-71.75971', 'b': '-16.49277,-71.64029'}
ANCHOR = '-16.59878,-71.75089,10'


def open_case(browser, width, design=None):
    page = browser.new_page(viewport={'width': width, 'height': 900})
    page.add_init_script("""
        window.requests = [];
        window.frequencies = [];
        window.Worker = class extends Worker {
            postMessage(data, ...rest) {
                window.requests.push(data.id ?? 'frontier');
                window.frequencies.push(data.params?.freqMHz);
                super.postMessage(data, ...rest);
            }
        };
    """)
    page.goto(URL + '?lang=es#' + urlencode(design or {**ENDPOINTS, 'r1': ANCHOR}), wait_until='domcontentloaded')
    expect(page.locator('.verdict')).to_be_visible()
    return page


def first_viable(page):
    option = page.locator('.option').filter(has=page.locator('.pill-good')).first
    expect(option).to_be_visible(timeout=30000)
    return option


def check_controls(browser, width):
    page = open_case(browser, width)
    keep = page.get_by_label('Conservar ubicaciones')
    keep.check()
    page.get_by_role('button', name='Quitar el repetidor 1').click()
    expect(keep).to_have_count(0)
    first_viable(page)
    selector = page.locator('.algorithm-panel select')
    expect(selector).to_be_enabled(timeout=30000)
    for algorithm in page.locator('.algorithm-panel option').evaluate_all(
            'options => options.map(o => o.value).filter(v => v !== "auto")'):
        page.evaluate('window.requests = []')
        selector.select_option(algorithm)
        page.wait_for_function('id => window.requests.includes(id)', arg=algorithm, timeout=15000)
        expect(selector).to_be_enabled(timeout=30000)
        assert set(page.evaluate('window.requests')) == {algorithm}
    selector.select_option('auto')
    first_viable(page).get_by_role('button', name='Usar esta opción').click()
    expect(page.locator('.verdict-good')).to_be_visible()
    page.evaluate('window.requests = []')
    page.get_by_label('Objetivo').select_option('margin')
    first_viable(page)
    assert page.evaluate('window.requests') == [], 'Expected reuse of the unchanged terrain and radio frontier'
    page.close()


def check_frequency(browser, width):
    # La Libertad, 14 km. Raising the original mast alone cannot recover this link.
    page = open_case(browser, width, {
        'a': '-8.05,-79.15358', 'b': '-8.05,-79.02642', 'r1': '-8.05,-79.03409,10',
    })
    expect(page.locator('.verdict-good')).to_be_visible()
    page.get_by_role('button', name='11 GHz', exact=True).click()
    page.wait_for_function('window.frequencies.includes(11000)', timeout=15000)
    expect(page.locator('.verdict-good')).to_have_count(0)
    first_viable(page).get_by_role('button', name='Usar esta opción').click()
    expect(page.locator('.verdict-good')).to_be_visible()
    assert 'r2' in parse_qs(urlsplit(page.url).fragment)
    page.close()


def check_anchor(browser, width):
    page = open_case(browser, width)
    page.get_by_label('R1 · Fijar sitio y altura').check()
    first_viable(page).get_by_role('button', name='Usar esta opción').click()
    expect(page.locator('.verdict-good')).to_be_visible()
    params = parse_qs(urlsplit(page.url).fragment)
    assert [ANCHOR] in params.values() and 'r2' in params
    expect(page.locator('.reoptimization-locks input:checked')).to_have_count(1)
    page.close()


if __name__ == '__main__':
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        for width in (1360, 390):
            check_frequency(browser, width)
            check_controls(browser, width)
            check_anchor(browser, width)
            print('Reoptimization checks passed at width', width)
        browser.close()
