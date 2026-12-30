import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { buildQuietTheme, themedHtml } from '../deploy/quiet-theme.mjs';
import { hashFrontendDist } from '../.github/workflows/scripts/build-info.mjs';
import { ASSET_CDN_END_MARKER, ASSET_CDN_START_MARKER } from '../functions/utils/assetCdn.js';

describe('Quiet theme build', () => {
    const link = '<link rel="stylesheet" href="/custom/quiet-theme.css">';

    it('keeps exactly one local stylesheet after the replaceable CDN block', async () => {
        const source = await readFile(new URL('../frontend-dist/index.html', import.meta.url), 'utf8');
        const html = themedHtml(source);
        assert.equal(themedHtml(html), html);
        assert.equal(html.split(link).length, 2);
        const start = html.indexOf(ASSET_CDN_START_MARKER);
        const end = html.indexOf(ASSET_CDN_END_MARKER);
        assert.ok(start >= 0 && start < end && end < html.indexOf(link));
        assert.ok(html.includes(link + '</head>'));
        assert.throws(() => themedHtml('<html></html>'), /Unexpected/);
    });

    it('rebuilds gzip and the manifest deterministically without hiding other changes', async () => {
        const root = await mkdtemp(join(tmpdir(), 'quiet-theme-'));
        const dist = join(root, 'frontend-dist');
        const index = join(dist, 'index.html');
        const manifest = join(dist, '.sanyue-build.json');
        const css = join(dist, 'custom/quiet-theme.css');
        const git = (...args) => execFileSync('git', args, { cwd: root });
        try {
            await mkdir(join(dist, 'custom'), { recursive: true });
            await writeFile(join(root, 'package.json'), '{"name":"cloudflare-imgbed","version":"1.0.0"}');
            await writeFile(join(root, '.gitignore'), 'frontend-dist/.sanyue-build.json\n');
            await writeFile(css, 'body {}');
            await writeFile(index, '<head></head>');
            await writeFile(index + '.gz', gzipSync('<head></head>'));
            git('init', '-q');
            git('add', '.');
            git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');

            await buildQuietTheme(root, {});
            const first = await readFile(manifest, 'utf8');
            assert.equal(JSON.parse(first).dirty, false);
            assert.equal(JSON.parse(first).frontendDistSha256, await hashFrontendDist(dist));
            assert.equal(gunzipSync(await readFile(index + '.gz')).toString(), '<head>' + link + '</head>');
            await buildQuietTheme(root, {});
            assert.equal(await readFile(manifest, 'utf8'), first);
            await writeFile(css, 'body { color: gray }');
            await buildQuietTheme(root, {});
            assert.equal(JSON.parse(await readFile(manifest, 'utf8')).dirty, true);
        } finally {
            await rm(root, { recursive: true, force: true });
        }
    });
});
