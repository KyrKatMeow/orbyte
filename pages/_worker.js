export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        let path = url.pathname;
        const method = request.method.toUpperCase();
        const isPushHost = url.hostname.toLowerCase() === 'push.orbyte.fun';
        const hostname = url.hostname.toLowerCase();
        const isBetaHost = hostname.startsWith('beta.') || hostname.endsWith('.orbytechat.pages.dev');
        // Keep beta accounts, messages, and uploads isolated from release data.
        // The chat-beta Worker is bound to the separate orbyte-beta-db database.
        const apiOrigin = isBetaHost ? 'https://beta.api.orbyte.fun' : 'https://api.orbyte.fun';
        const isIOSHost = url.hostname.toLowerCase() === 'ios.orbyte.fun';
        const isAltStoreHost = url.hostname.toLowerCase() === 'as.orbyte.fun';
        const isDownloadHost = url.hostname.toLowerCase() === 'download.orbyte.fun';
        const isByteHost = url.hostname.toLowerCase() === 'byte.orbyte.fun';

        const CSP = [
            "default-src 'self'",
            "base-uri 'self'",
            "object-src 'none'",
            "frame-ancestors 'none'",
            "script-src 'self' 'unsafe-inline' https://cdn.whop.com https://js.whop.com https://*.whop.com https://unpkg.com",
            "style-src 'self' 'unsafe-inline' https://unpkg.com",
            "img-src 'self' data: blob: https:",
            "media-src 'self' data: blob: https:",
            "font-src 'self' data:",
            "connect-src 'self' https://api.orbyte.fun wss://api.orbyte.fun https://beta.api.orbyte.fun wss://beta.api.orbyte.fun https://api.github.com https://api.whop.com https://*.whop.com https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com",
            "frame-src 'self' https://*.orbytechat.pages.dev https://*.whop.com https://whop.com https://api.orbyte.fun https://beta.api.orbyte.fun",
            "worker-src 'self' blob:",
            "manifest-src 'self'",
            "form-action 'self' https://*.whop.com https://whop.com",
            "upgrade-insecure-requests"
        ].join('; ');
        const DISCORD_ACTIVITY_ANCESTORS = "https://discord.com https://discordapp.com https://ptb.discord.com https://ptb.discordapp.com https://canary.discord.com https://canary.discordapp.com https://staging.discord.co https://pax.discord.com";

        const applySecurityHeaders = (headers, contentType = '') => {
            headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
            headers.set('X-Content-Type-Options', 'nosniff');
            headers.set('X-Frame-Options', 'DENY');
            headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
            headers.set('X-Permitted-Cross-Domain-Policies', 'none');
            headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
            headers.set('Cross-Origin-Resource-Policy', 'same-origin');
            headers.set('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self), geolocation=(self), usb=(), serial=(), accelerometer=(), gyroscope=(), magnetometer=()');
            if (String(contentType || headers.get('content-type') || '').includes('text/html')) {
                headers.set('Content-Security-Policy', CSP);
            }
            return headers;
        };

        const secureResponse = (response, extra = {}) => {
            const headers = applySecurityHeaders(new Headers(response.headers));
            const location = headers.get('Location');
            headers.delete('Location');
            let safeMobileDestination = false;
            try {
                const target = new URL(location);
                safeMobileDestination = target.origin === 'https://www.orbyte.fun' && target.pathname === '/pwa/' && !target.hash;
            } catch {}
            // Preserve only path-relative redirects emitted by Pages assets. Absolute
            // redirects are stripped except for the fixed, canonical mobile client.
            if (safeMobileDestination ||
                location?.startsWith('/') && !location.startsWith('//') && !location.includes('\\')) {
                headers.set('Location', location);
            }
            headers.set('X-Orbyte-Router', 'R318');
            for (const [key, value] of Object.entries(extra)) headers.set(key, String(value));
            return new Response(response.body, {
                status: response.status,
                statusText: response.statusText,
                headers
            });
        };

        if (isBetaHost && (path === '/api' || path.startsWith('/api/') || path.startsWith('/media/'))) {
            const upstreamHeaders = new Headers(request.headers);
            upstreamHeaders.delete('Origin');
            upstreamHeaders.delete('Host');
            upstreamHeaders.delete('Content-Length');
            const upstreamBody = method === 'GET' || method === 'HEAD' ? undefined : await request.arrayBuffer();
            const upstreamRequest = new Request(`${apiOrigin}${path}${url.search}`, {
                method,
                headers: upstreamHeaders,
                body: upstreamBody,
                redirect: 'manual'
            });
            const upstreamResponse = await fetch(upstreamRequest);
            // Preserve the live upgrade handle for voice and real-time chat sockets.
            if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket' && upstreamResponse.webSocket) {
                return upstreamResponse;
            }
            return secureResponse(upstreamResponse, { 'Cache-Control': 'no-store', 'X-Orbyte-Beta-API-Proxy': '1' });
        }

        const friendlyErrorPage = (title, message, status = 500) => {
            const safeTitle = String(title || 'Orbyte could not open this page').replace(/[<>&\"']/g, '');
            const safeMessage = String(message || 'Please reload Orbyte and try again.').replace(/[<>&]/g, '');
            const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${safeTitle}</title><style>*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:#0e0f11;color:#f2f3f5;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}body{display:grid;place-items:center;padding:24px}.card{width:min(520px,100%);padding:28px;border:1px solid #2b2d31;border-radius:18px;background:#151619;box-shadow:0 24px 80px #0008}.mark{width:48px;height:48px;display:grid;place-items:center;border-radius:14px;background:#5865f2;font-size:25px;font-weight:900}.card h1{margin:18px 0 8px;font-size:24px}.card p{margin:0;color:#b5bac1;line-height:1.55}.actions{display:flex;gap:10px;margin-top:22px}.actions button{border:0;border-radius:9px;padding:11px 15px;background:#5865f2;color:white;font:inherit;font-weight:750;cursor:pointer}.actions button.secondary{background:#2b2d31}</style></head><body><main class="card"><div class="mark">O</div><h1>${safeTitle}</h1><p>${safeMessage}</p><div class="actions"><button onclick="location.reload()">Reload Orbyte</button><button class="secondary" onclick="location.href='/'">Go Home</button></div></main></body></html>`;
            const headers = applySecurityHeaders(new Headers({
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-store'
            }), 'text/html');
            return new Response(method === 'HEAD' ? null : body, { status, headers });
        };

        // The beta site runs the shared Expo / React Native Web client. Serve
        // real exported assets first, then route client-side paths to its SPA shell.
        if (['GET', 'HEAD'].includes(method) && (path === '/rn' || path.startsWith('/rn/'))) {
            const response = await env.ASSETS.fetch(request);
            if (response.status !== 404 || !(request.headers.get('accept') || '').includes('text/html')) {
                return secureResponse(response, { 'X-Orbyte-Beta': '1', 'X-Orbyte-Client': 'react-native-web' });
            }
            const shellUrl = new URL(request.url);
            shellUrl.pathname = '/rn/index.html';
            shellUrl.search = '';
            const shell = await env.ASSETS.fetch(new Request(shellUrl, { method, headers: request.headers }));
            return secureResponse(shell, { 'Cache-Control': 'no-store', 'X-Orbyte-Beta': '1', 'X-Orbyte-Client': 'react-native-web' });
        }

        // Keep the previous mobile web shell as the mobile entry point. The
        // shared React Native client remains available directly at `/rn/`.
        if (['GET', 'HEAD'].includes(method) && ['/mobile', '/mobile/', '/mobile.html'].includes(path)) {
            const mobileUrl = new URL(request.url);
            // Pages canonicalizes `.html` paths back to the clean URL. Fetch
            // the clean asset path here to avoid a worker-level redirect loop.
            mobileUrl.pathname = '/mobile';
            const response = await env.ASSETS.fetch(new Request(mobileUrl, {
                method,
                headers: request.headers,
                redirect: 'manual'
            }));
            return secureResponse(response, {
                'Cache-Control': 'no-store',
                'X-Orbyte-Client': 'mobile-web-legacy'
            });
        }

        const VENDOR = Object.freeze({
            '/vendor/qrcode.min.js': ['https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js', 31536000],
            '/vendor/qrcode-browser.min.js': ['https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js', 31536000],
            '/vendor/jsqr.js': ['https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js', 31536000],
            '/vendor/jsqr-fallback.js': ['https://unpkg.com/jsqr@1.4.0/dist/jsQR.js', 31536000],
            '/vendor/lucide.js': ['https://cdn.jsdelivr.net/npm/lucide@1.27.0/dist/umd/lucide.js', 31536000],
            '/vendor/firebase-app-compat.js': ['https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js', 31536000],
            '/vendor/firebase-messaging-compat.js': ['https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js', 31536000],
        });

        if (method !== 'GET' && method !== 'HEAD') {
            return secureResponse(await env.ASSETS.fetch(request));
        }

        if (isByteHost) {
            if (path === '/download/latest.json' && env.UPDATES) {
                const release = await env.UPDATES.get('downloads/byte/latest.json');
                if (release) {
                    const headers = applySecurityHeaders(new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }), 'application/json');
                    headers.set('X-Orbyte-Site', 'byte-update-feed');
                    return new Response(method === 'HEAD' ? null : release.body, { status: 200, headers });
                }
            }
            if (path === '/download') path = '/download/index.html';
            const bytePath = path === '/' ? '/byte/index.html' : path === '/icon.png' ? '/byte/icon-512.png' : `/byte${path}`;
            const assetUrl = new URL(request.url);
            assetUrl.pathname = bytePath;
            const response = await env.ASSETS.fetch(new Request(assetUrl, { method, headers: request.headers }));
            const revalidateByteAsset = /\.(?:html|js|css|webmanifest|svg|json)$/i.test(bytePath);
            return secureResponse(response, { 'X-Orbyte-Site': 'byte', 'Cache-Control': revalidateByteAsset ? 'no-cache' : 'public, max-age=300', ...(path === '/sw.js' ? { 'Service-Worker-Allowed': '/' } : {}) });
        }

        if (VENDOR[path]) {
            const [target, ttl] = VENDOR[path];
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort('vendor dependency timeout'), 8000);
            let upstream;
            try {
                upstream = await fetch(target, {
                    redirect: 'follow',
                    signal: controller.signal,
                    cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': ttl, '400-599': 0 } }
                });
            } catch {
                const headers = applySecurityHeaders(new Headers({
                    'Content-Type': 'application/javascript; charset=utf-8',
                    'Cache-Control': 'no-store',
                    'Retry-After': '5',
                    'X-Orbyte-Dependency': 'temporarily-unavailable'
                }));
                return new Response(method === 'HEAD' ? null : 'throw new Error("An Orbyte helper could not be loaded. Please retry this action.");', { status: 503, headers });
            } finally {
                clearTimeout(timeout);
            }
            if (!upstream.ok) {
                const headers = applySecurityHeaders(new Headers({
                    'Content-Type': 'application/javascript; charset=utf-8',
                    'Cache-Control': 'no-store',
                    'Retry-After': '5',
                    'X-Orbyte-Dependency': 'temporarily-unavailable'
                }));
                return new Response(method === 'HEAD' ? null : 'throw new Error("An Orbyte helper could not be loaded. Please retry this action.");', { status: 503, headers });
            }
            const headers = new Headers(upstream.headers);
            headers.set('Content-Type', 'application/javascript; charset=utf-8');
            headers.set('Cache-Control', `public, max-age=${ttl}${ttl > 3600 ? ', immutable' : ''}`);
            headers.set('X-Content-Type-Options', 'nosniff');
            headers.set('Cross-Origin-Resource-Policy', 'same-origin');
            return new Response(method === 'HEAD' ? null : upstream.body, { status: 200, headers });
        }
        const ua = request.headers.get('user-agent') || '';
        const mobileHint = request.headers.get('sec-ch-ua-mobile') === '?1';
        const forceDesktop = url.searchParams.get('desktop') === '1';
        const forceMobile = url.searchParams.get('mobile') === '1';
        const looksMobile = mobileHint ||
            /Android|iPhone|iPod|iPad|IEMobile|Opera Mini|Mobile/i.test(ua) ||
            (/Macintosh/i.test(ua) && /Mobile\//i.test(ua));
        const useMobile = !forceDesktop && (forceMobile || looksMobile);
        const assetRequest = pathname => {
            const assetUrl = new URL(request.url);
            assetUrl.pathname = pathname;
            assetUrl.search = '';
            return new Request(assetUrl, {
                method,
                headers: request.headers,
                redirect: 'manual'
            });
        };
        const fetchAssetFinal = async (pathname, maxRedirects = 5) => {
            let current = pathname;
            for (let i = 0; i <= maxRedirects; i++) {
                const response = await env.ASSETS.fetch(assetRequest(current));
                if (response.status < 300 || response.status >= 400) {
                    return response;
                }
                const location = response.headers.get('Location');
                if (!location)
                    return response;
                const next = new URL(location, url);
                if (next.origin !== url.origin)
                    return response;
                if (next.pathname === current) {
                    return new Response('Asset routing loop', {
                        status: 508,
                        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
                    });
                }
                current = next.pathname;
            }
            return new Response('Too many internal asset redirects', {
                status: 508,
                headers: { 'Content-Type': 'text/plain; charset=utf-8' }
            });
        };
        const wrapped = (response, extra = {}) => secureResponse(response, extra);
        if (isIOSHost && (method === 'GET' || method === 'HEAD')) {
            if (path === '/' || path === '/index.html') {
                const iosUrl = new URL(request.url);
                iosUrl.pathname = '/ios/index.html';
                const response = await env.ASSETS.fetch(new Request(iosUrl, { method, headers: request.headers }));
                return wrapped(response, { 'Cache-Control': 'no-store', 'X-Orbyte-Site': 'ios-guide' });
            }
        }
        if (isDownloadHost && (method === 'GET' || method === 'HEAD')) {
            if (path === '/' || path === '/index.html') {
                const response = await fetchAssetFinal('/apps/index.html');
                return wrapped(response, { 'Cache-Control': 'public, max-age=300', 'X-Orbyte-Site': 'downloads' });
            }
            if (path === '/favicon.ico') path = '/assets/icon.png';
        }
        if (isAltStoreHost && (method === 'GET' || method === 'HEAD')) {
            if (path === '/' || path === '/source.json') {
                const source = env.UPDATES ? await env.UPDATES.get('altstore/source.json') : null;
                if (!source) return new Response('AltStore source is not published yet', { status: 404, headers: { 'Cache-Control': 'no-store' } });
                return new Response(method === 'HEAD' ? null : source.body, { status: 200, headers: applySecurityHeaders(new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }), 'application/json') });
            }
        }
        if (isBetaHost && (method === 'GET' || method === 'HEAD') && path === '/beta-altstore/source.json') {
            const source = env.UPDATES ? await env.UPDATES.get('beta/altstore/source.json') : null;
            if (source) return new Response(method === 'HEAD' ? null : source.body, { status: 200, headers: applySecurityHeaders(new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }), 'application/json') });
            return wrapped(await fetchAssetFinal(path), { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' });
        }
        if (isPushHost && (method === 'GET' || method === 'HEAD')) {
            const pushAssets = {
                '/': '/push-helper/index.html',
                '/index.html': '/push-helper/index.html',
                '/manifest.webmanifest': '/push-helper/manifest.webmanifest',
                '/helper.js': '/push-helper/helper.js',
                '/push-sw.js': '/push-helper/sw.js',
                '/apple-touch-icon.png': '/assets/icon.png',
                '/icon-192.png': '/push-helper/icon-192.png',
                '/icon-512.png': '/push-helper/icon-512.png'
            };
            if (path === '/open') {
                const dm = url.searchParams.get('dm_id') || '';
                const channel = url.searchParams.get('channel_id') || '';
                const post = url.searchParams.get('post_id') || '';
                const fallback = dm
                    ? `https://orbyte.fun/mobile?open_dm=${encodeURIComponent(dm)}`
                    : channel
                        ? `https://orbyte.fun/mobile?server_id=${encodeURIComponent(url.searchParams.get('server_id') || '')}&channel_id=${encodeURIComponent(channel)}`
                        : post
                            ? `https://orbyte.fun/mobile?open_post=${encodeURIComponent(post)}`
                            : 'https://orbyte.fun/mobile';
                const deepLink = dm ? `orbyte://dm/${encodeURIComponent(dm)}` : channel ? `orbyte://channel/${encodeURIComponent(channel)}` : post ? `orbyte://post/${encodeURIComponent(post)}` : 'orbyte://';
                const body = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Open Orbyte</title><style>body{margin:0;min-height:100svh;display:grid;place-items:center;background:#101116;color:#f5f5f7;font:17px -apple-system,BlinkMacSystemFont,system-ui,sans-serif}.card{width:min(360px,calc(100% - 40px));padding:28px;border:1px solid #ffffff20;border-radius:24px;background:#ffffff0c;text-align:center}a{color:#a9b4ff}</style><main class="card"><h1>Opening Orbyte</h1><p>Taking you to your conversation…</p><a id="fallback" href="${fallback}">Continue in Orbyte web</a></main><script>const target=${JSON.stringify(deepLink)};setTimeout(()=>{location.href=target},40);setTimeout(()=>{document.querySelector('#fallback').focus()},1800)</script></html>`;
                return new Response(method === 'HEAD' ? null : body, { status: 200, headers: applySecurityHeaders(new Headers({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }), 'text/html') });
            }
            if (path === '/sw.js') path = '/push-helper/sw.js';
            else if (path === '/assets/icon.png') path = '/assets/icon.png';
            else if (pushAssets[path]) path = pushAssets[path];
            else return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
            const assetUrl = new URL(request.url);
            assetUrl.pathname = path;
            const response = await env.ASSETS.fetch(new Request(assetUrl, { method, headers: request.headers }));
            const contentType = path.endsWith('.js') ? 'application/javascript; charset=utf-8' : path.endsWith('.webmanifest') ? 'application/manifest+json; charset=utf-8' : path.endsWith('.png') ? 'image/png' : undefined;
            const cacheControl = path.endsWith('.html') || path.endsWith('/sw.js') || path.endsWith('.webmanifest') || path.endsWith('/helper.js')
                ? 'no-store'
                : 'public, max-age=300';
            return wrapped(response, { 'Cache-Control': cacheControl, ...(contentType ? { 'Content-Type': contentType } : {}) });
        }
        const serveAppShell = async ({ forceDesktop = false } = {}) => {
            // The classic Orbyte client is the only desktop shell. The experimental
            // rewrites have been removed so links and query parameters cannot route
            // users back into the incomplete replacement clients.
            const desktopPath = '/index.html';
            const mobileShell = useMobile && !forceDesktop && !isBetaHost;
            let response = await fetchAssetFinal(mobileShell ? '/pwa/' : desktopPath);
            if (response.status === 404) {
                response = await fetchAssetFinal(mobileShell ? '/pwa/index.html' : '/index.html');
            }
            if (!response.ok) {
                return friendlyErrorPage('Orbyte could not load', `The app shell returned HTTP ${response.status}. Please reload and try again.`, response.status || 500);
            }
            const contentType = String(response.headers.get('content-type') || '');
            if (!contentType.includes('text/html')) {
                return friendlyErrorPage('Orbyte received an invalid page', 'The server returned something other than the Orbyte app. Reloading usually fixes this after a deployment.', 502);
            }
            const contentLength = Number(response.headers.get('content-length') || 0);
            if (method !== 'HEAD' && (!contentLength || contentLength < 640)) {
                const sample = (await response.clone().text()).trim();
                let shellIsUsable = Boolean(sample) && (/^<!doctype|^<html/i.test(sample) || !/^(?:\\n|\\r|\s|n)+$/i.test(sample));
                if (!shellIsUsable) {
                    // Pages can briefly serve the default route as a whitespace-only
                    // response while the asset manifest is settling. Retry the concrete
                    // HTML asset before returning an empty invite page to the browser.
                    const fallbackPath = mobileShell ? '/pwa/index.html' : desktopPath;
                    const fallback = await fetchAssetFinal(fallbackPath);
                    if (fallback.ok && String(fallback.headers.get('content-type') || '').includes('text/html')) {
                        const fallbackSample = (await fallback.clone().text()).trim();
                        shellIsUsable = Boolean(fallbackSample) && (/^<!doctype|^<html/i.test(fallbackSample) || !/^(?:\\n|\\r|\s|n)+$/i.test(fallbackSample));
                        if (shellIsUsable) {
                            response = fallback;
                        }
                    }
                    if (!shellIsUsable) {
                        return friendlyErrorPage('Orbyte did not finish loading', 'The app returned an incomplete loading response. Reload Orbyte; if it repeats, wait a moment for the deployment to finish.', 502);
                    }
                }
            }
            const shellHeaders = {
                'X-Orbyte-App-Route': path,
                'X-Orbyte-Client': mobileShell ? 'mobile-web' : 'desktop',
                'X-Orbyte-Desktop-Shell': mobileShell ? 'mobile-web' : 'classic'
            };
            // Invite pages are link-entry points. Avoid caching a transient shell
            // response at the edge while still allowing the normal app shell to cache.
            if (/^\/invites(?:\/|$)/i.test(path))
                shellHeaders['Cache-Control'] = 'no-store';
            const shell = wrapped(response, shellHeaders);
            if (path === '/activity' || path === '/activity/') {
                const activityHeaders = new Headers(shell.headers);
                activityHeaders.delete('X-Frame-Options');
                activityHeaders.set('Cross-Origin-Resource-Policy', 'cross-origin');
                activityHeaders.set('Content-Security-Policy', CSP.replace("frame-ancestors 'none'", `frame-ancestors ${DISCORD_ACTIVITY_ANCESTORS}`));
                activityHeaders.set('X-Orbyte-Discord-Activity', '1');
                return new Response(shell.body, { status: shell.status, statusText: shell.statusText, headers: activityHeaders });
            }
            return shell;
        };

        // Keep a directly reachable beta route for exercising the classic
        // desktop client while the beta root remains on the React Native app.
        if (['GET', 'HEAD'].includes(method) && isBetaHost && (path === '/desktop' || path === '/desktop/')) {
            const response = await serveAppShell({ forceDesktop: true });
            const headers = new Headers(response.headers);
            headers.set('Cache-Control', 'no-store');
            headers.set('X-Orbyte-Beta', '1');
            return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
        }

        const serveServerPage = async (encodedSlug) => {
            let slug = encodedSlug;
            try {
                slug = decodeURIComponent(encodedSlug);
            }
            catch { }
            let response = await fetchAssetFinal('/server-page');
            if (response.status === 404) {
                response = await fetchAssetFinal('/server-page.html');
            }
            if (method === 'HEAD' || !response.ok) {
                return wrapped(response, { 'X-Orbyte-Server-Slug': slug });
            }
            const contentType = response.headers.get('content-type') || '';
            if (!contentType.includes('text/html')) {
                return wrapped(response, { 'X-Orbyte-Server-Slug': slug });
            }
            const transformed = new HTMLRewriter()
                .on('[data-orbyte-server-public]', {
                element(element) {
                    element.setAttribute('data-slug', slug);
                }
            })
                .transform(response);
            return wrapped(transformed, { 'X-Orbyte-Server-Slug': slug });
        };
        if (/\/{2,}/.test(path)) {
            const normalized = path.replace(/\/{2,}/g, '/');
            const target = new URL(normalized, url);
            target.search = url.search;
            return Response.redirect(target.toString(), 302);
        }
        // Keep both the short invite alias and legacy /invites links working.
        // Use the classic shell here because it owns the invite preview/join flow;
        // the mobile shell is selected for phone and tablet user agents.
        if (['GET', 'HEAD'].includes(method) && /^\/(?:i|invites)\/[A-Za-z0-9_-]{1,128}\/?$/i.test(path)) {
            const inviteShell = await fetchAssetFinal(useMobile ? '/mobile' : '/index.html');
            if (!inviteShell.ok) return friendlyErrorPage('Invite unavailable', 'Orbyte could not load this invite. Please try again.', inviteShell.status || 500);
            return secureResponse(inviteShell, {
                'Cache-Control': 'no-store',
                'X-Orbyte-Invite-Alias': path,
                'X-Orbyte-Client': useMobile ? 'mobile-web-legacy' : 'desktop'
            });
        }
        if (isBetaHost && (path === '/index.html' || path === '/servers' || path === '/servers/' || path === '/friends' || path === '/friends/' || path === '/feed' || path === '/feed/' || path === '/plus' || path === '/plus/' || path === '/map' || path === '/map/' || path === '/dms' || path === '/dms/' || path === '/profile' || path === '/profile/' || path === '/settings' || path.startsWith('/settings/'))) {
            return serveAppShell({ forceDesktop: true });
        }
        if (path === '/') return serveAppShell({ forceDesktop: isBetaHost });
        if (path === '/index.html') return serveAppShell();
        if (path === '/push-helper' || path === '/push-helper/') {
            const response = await fetchAssetFinal('/push-helper/index.html');
            return wrapped(response, { 'Cache-Control': 'no-store' });
        }
        if (path === '/push-helper/open') {
            const dm = url.searchParams.get('dm_id') || '';
            const channel = url.searchParams.get('channel_id') || '';
            const post = url.searchParams.get('post_id') || '';
            const query = new URLSearchParams(url.search);
            const fallback = dm
                ? `/mobile.html?open_dm=${encodeURIComponent(dm)}`
                : channel
                    ? `/mobile.html?server_id=${encodeURIComponent(query.get('server_id') || '')}&channel_id=${encodeURIComponent(channel)}`
                    : post
                        ? `/mobile.html?open_post=${encodeURIComponent(post)}`
                        : '/mobile.html';
            const deepLink = dm ? `orbyte://dm/${encodeURIComponent(dm)}` : channel ? `orbyte://channel/${encodeURIComponent(channel)}` : post ? `orbyte://post/${encodeURIComponent(post)}` : '';
            const body = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Opening Orbyte</title><style>body{margin:0;min-height:100svh;display:grid;place-items:center;background:#101116;color:#f5f5f7;font:17px -apple-system,BlinkMacSystemFont,system-ui,sans-serif}.card{width:min(360px,calc(100% - 40px));padding:28px;border:1px solid #ffffff20;border-radius:24px;background:#ffffff0c;text-align:center}a{display:inline-block;margin:8px;color:#a9b4ff}</style><main class="card"><h1>Opening Orbyte</h1><p>Taking you to your conversation…</p><a id="fallback" href="${fallback}">Continue in Orbyte web</a></main><script>const target=${JSON.stringify(deepLink)};const fallback=${JSON.stringify(fallback)};if(target){location.href=target}else{location.replace(fallback)}</script></html>`;
            return new Response(method === 'HEAD' ? null : body, { status: 200, headers: applySecurityHeaders(new Headers({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }), 'text/html') });
        }
        if (/^\/downloads\/(?:updates|ios|android|byte\/(?:macos|ios))\/[A-Za-z0-9._-]+$/.test(path) && env.UPDATES) {
            // These mobile artifact URLs are intentionally stable across releases.
            // Never mark them immutable or clients (including AltStore) can keep
            // downloading an older IPA/APK after the R2 object has been replaced.
            const mutableMobileAsset = /^\/downloads\/(?:ios\/Orbyte\.ipa|android\/(?:Orbyte\.apk|mobile-release\.json)|byte\/macos\/Byte\.zip)$/i.test(path);
            const downloadCacheControl = mutableMobileAsset
                ? 'no-store'
                : /\/latest[^/]+\.ya?ml$/i.test(path)
                    ? 'no-cache'
                    : 'public, max-age=31536000, immutable';
            const key = isBetaHost && /^\/downloads\/ios\/Orbyte-beta-[A-Za-z0-9._-]+\.ipa$/i.test(path)
                ? `beta/${path.slice(1)}`
                : path.slice(1);
            const multipartManifest = await env.UPDATES.get(`${key}.manifest.json`);
            if (multipartManifest) {
                let manifest;
                try { manifest = JSON.parse(await multipartManifest.text()); }
                catch { return new Response('Invalid update manifest', { status: 500 }); }
                if (!Number.isSafeInteger(manifest.size) || manifest.size < 1 || !Array.isArray(manifest.parts) || !manifest.parts.length || manifest.parts.some(part => typeof part.key !== 'string' || !Number.isSafeInteger(part.size) || part.size < 1)) {
                    return new Response('Invalid update manifest', { status: 500 });
                }
                const totalSize = manifest.parts.reduce((total, part) => total + part.size, 0);
                if (totalSize !== manifest.size) return new Response('Invalid update manifest', { status: 500 });
                let start = 0;
                let end = manifest.size - 1;
                const rangeHeader = request.headers.get('Range') || '';
                if (rangeHeader) {
                    const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/i);
                    if (!match || (!match[1] && !match[2])) {
                        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${manifest.size}` } });
                    }
                    if (!match[1]) {
                        const suffixLength = Number(match[2]);
                        if (!suffixLength) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${manifest.size}` } });
                        start = Math.max(0, manifest.size - suffixLength);
                    } else {
                        start = Number(match[1]);
                        if (match[2]) end = Math.min(manifest.size - 1, Number(match[2]));
                    }
                    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= manifest.size) {
                        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${manifest.size}` } });
                    }
                }
                const headers = new Headers({
                    'Content-Type': manifest.contentType || 'application/octet-stream',
                    'Content-Length': String(end - start + 1),
                    'Accept-Ranges': 'bytes',
                    'ETag': multipartManifest.httpEtag,
                    'Cache-Control': downloadCacheControl
                });
                const partial = Boolean(rangeHeader);
                if (partial) headers.set('Content-Range', `bytes ${start}-${end}/${manifest.size}`);
                if (method === 'HEAD') return new Response(null, { status: partial ? 206 : 200, headers: applySecurityHeaders(headers) });
                const selectedParts = [];
                let partOffset = 0;
                for (const part of manifest.parts) {
                    const partStart = partOffset;
                    const partEnd = partOffset + part.size - 1;
                    partOffset += part.size;
                    if (partEnd < start || partStart > end) continue;
                    const localStart = Math.max(0, start - partStart);
                    const localEnd = Math.min(part.size - 1, end - partStart);
                    const object = await env.UPDATES.get(part.key, { range: { offset: localStart, length: localEnd - localStart + 1 } });
                    if (!object) return new Response('Update archive part not found', { status: 500 });
                    selectedParts.push(object.body);
                }
                let partIndex = 0;
                let reader;
                const body = new ReadableStream({
                    async pull(controller) {
                        while (true) {
                            if (!reader) {
                                if (partIndex >= selectedParts.length) { controller.close(); return; }
                                reader = selectedParts[partIndex++].getReader();
                            }
                            const result = await reader.read();
                            if (result.done) { reader.releaseLock(); reader = undefined; continue; }
                            controller.enqueue(result.value);
                            return;
                        }
                    },
                    cancel(reason) { return reader?.cancel(reason); }
                });
                return new Response(body, { status: partial ? 206 : 200, headers: applySecurityHeaders(headers) });
            }
            const object = await env.UPDATES.get(key, { range: request.headers });
            if (object) {
                const headers = new Headers();
                object.writeHttpMetadata(headers);
                headers.set('ETag', object.httpEtag);
                headers.set('Accept-Ranges', 'bytes');
                headers.set('Cache-Control', downloadCacheControl);
                let status = 200;
                if (object.range) {
                    const { offset, length } = object.range;
                    headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
                    headers.set('Content-Length', String(length));
                    status = 206;
                }
                if (method === 'HEAD') {
                    headers.set('Content-Length', String(object.size));
                    return new Response(null, { status: 200, headers: applySecurityHeaders(headers) });
                }
                return new Response(object.body, { status, headers: applySecurityHeaders(headers) });
            }
        }
        const eventShareMatch = path.match(/^\/events\/([^/]+)\/?$/i);
        if (eventShareMatch) {
            const escapeHTML = value => String(value || '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
            let event = null;
            try {
                const response = await fetch(`${apiOrigin}/api/events/${encodeURIComponent(decodeURIComponent(eventShareMatch[1]))}`, { headers: { Accept: 'application/json' } });
                if (response.ok) event = (await response.json()).event || null;
            } catch {}
            if (!event) return friendlyErrorPage('Event unavailable', 'This event may have been removed or the link may be incomplete.', 404);
            const title = escapeHTML(event.title || 'Orbyte event');
            const description = escapeHTML(event.description || `Join ${event.going_count || 0} people at ${event.location_name || 'this event'}.`);
            const location = escapeHTML(event.location_name || 'Location to be announced');
            const host = escapeHTML(event.host_display_name || event.host_username || 'Orbyte member');
            const date = new Date(Number(event.starts_at || 0)).toLocaleString('en', { dateStyle: 'full', timeStyle: 'short' });
            const price = event.is_paid ? escapeHTML(event.price_text || 'Paid') : 'Free';
            const image = event.cover_image_url ? (String(event.cover_image_url).startsWith('http') ? event.cover_image_url : `${apiOrigin}${event.cover_image_url}`) : '';
            const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#10111a"><title>${title} · Orbyte Events</title><meta name="description" content="${description}"><meta property="og:type" content="website"><meta property="og:title" content="${title} · Orbyte Events"><meta property="og:description" content="${description}">${image ? `<meta property="og:image" content="${escapeHTML(image)}">` : ''}<style>*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 20% 0%,#29245a,#10111a 55%);color:#f7f7fb;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;min-height:100vh;display:grid;place-items:center;padding:24px}.card{width:min(620px,100%);overflow:hidden;border:1px solid #ffffff20;border-radius:28px;background:#181923;box-shadow:0 30px 100px #0008}.cover{height:250px;background:linear-gradient(135deg,#535cf2,#9d55d9);background-size:cover;background-position:center}.content{padding:26px}.brand{color:#aeb3ff;font-size:12px;letter-spacing:.18em;font-weight:800}.top{display:flex;align-items:center;gap:10px;margin:14px 0}.pill{border-radius:99px;padding:5px 11px;background:#ffffff12;color:#d9dbff;font-size:13px;font-weight:700}h1{font-size:32px;line-height:1.15;margin:10px 0 8px}p{color:#c5c6d0}.meta{display:grid;gap:10px;margin:22px 0;color:#e0e1eb}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:24px}.button{display:inline-block;padding:12px 17px;border-radius:13px;background:#5865f2;color:white;text-decoration:none;font-weight:750}.secondary{background:#292a37;color:#ededf6}.host{color:#aeb0bf;font-size:14px}@media(max-width:520px){body{padding:12px}.card{border-radius:21px}.cover{height:190px}.content{padding:21px}h1{font-size:27px}}</style></head><body><main class="card"><div class="cover" ${image ? `style="background-image:linear-gradient(#0002,#0002),url('${escapeHTML(image)}')"` : ''}></div><div class="content"><div class="brand">ORBYTE · EVENTS</div><div class="top"><span class="pill">${price}</span><span class="pill">${Number(event.going_count || 0)} going</span></div><h1>${title}</h1><div class="host">Hosted by ${host}</div><p>${description}</p><div class="meta"><div>◷ &nbsp;${escapeHTML(date)}</div><div>⌖ &nbsp;${location}</div></div><div class="actions"><a class="button" href="https://orbyte.fun/mobile?event=${encodeURIComponent(event.id)}">Open Orbyte</a>${event.lat != null && event.lng != null ? `<a class="button secondary" href="https://maps.apple.com/?daddr=${encodeURIComponent(event.lat)},${encodeURIComponent(event.lng)}">Directions</a>` : ''}</div></div></main></body></html>`;
            const headers = applySecurityHeaders(new Headers({'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=30, stale-while-revalidate=60'}), 'text/html');
            return new Response(method === 'HEAD' ? null : body, {status:200,headers});
        }
        const addProfileMatch = path.match(/^\/add\/([A-Za-z0-9_-]{1,128})\/?$/i);
        if (addProfileMatch) {
            const target = encodeURIComponent(addProfileMatch[1]);
            const headers = applySecurityHeaders(new Headers({ 'Cache-Control': 'no-store' }));
            headers.set('Location', `https://orbyte.fun/mobile.html?add_friend=${target}`);
            return new Response(null, { status: 302, headers });
        }
        const mobileGiftMatch = path.match(/^\/gifts\/([A-Za-z0-9_-]{1,128})\/?$/i);
        const userAgent = request.headers.get('user-agent') || '';
        if (mobileGiftMatch && /android|iphone|ipad|ipod|mobile/i.test(userAgent)) {
            const target = new URL('/pwa/', url);
            target.searchParams.set('gift', mobileGiftMatch[1]);
            const headers = applySecurityHeaders(new Headers({ 'Cache-Control': 'no-store' }));
            headers.set('Location', target.toString());
            return new Response(null, { status: 302, headers });
        }
        // Invite entry always needs the confirmation shell, including on mobile.
        if (/^\/invites(?:\/[A-Za-z0-9_-]{1,128})?\/?$/i.test(path)) {
            return serveAppShell({ forceDesktop: true });
        }
        const APP_ROUTE = path === '/activity' || path === '/activity/' ||
            path === '/friends' || path === '/friends/' ||
            path === '/feed' || path === '/feed/' ||
            path === '/plus' || path === '/plus/' ||
            path === '/message-requests' || path === '/message-requests/' ||
            path === '/gifts' || path === '/gifts/' ||
            path === '/oauth2/authorize' || path === '/oauth2/authorize/' ||
            path === '/oauth2/device' || path === '/oauth2/device/' ||
            /^\/gifts\/[^/]+\/?$/i.test(path) ||
            /^\/channels\/[^/]+\/?$/i.test(path) ||
            /^\/dms\/[^/]+\/?$/i.test(path) ||
            /^\/users\/[^/]+\/?$/i.test(path) ||
            /^\/settings(?:\/[^/]+)?\/?$/i.test(path) ||
            /^\/plus-trial\/[^/]+\/?$/i.test(path);
        if (APP_ROUTE) {
            // Keep deep links into settings, social, commerce, and accounts on
            // the complete desktop client.
            url.searchParams.set('classic', '1');
            return serveAppShell({ forceDesktop: path.startsWith('/oauth2/') || path === '/activity' || path === '/activity/' });
        }
        if (path === '/servers' || path === '/servers/') {
            let response = await fetchAssetFinal('/servers');
            if (response.status === 404)
                response = await fetchAssetFinal('/servers.html');
            return wrapped(response);
        }
        const serverMatch = path.match(/^\/servers\/([^/]+)\/?$/i);
        if (serverMatch) {
            return serveServerPage(serverMatch[1]);
        }
        const asset = await env.ASSETS.fetch(request);
        if (asset.status === 404 && (request.headers.get('accept') || '').includes('text/html')) {
            if (isBetaHost) return serveAppShell({ forceDesktop: true });
            return friendlyErrorPage('Page not found', 'This Orbyte page does not exist or the link is outdated.', 404);
        }
        return wrapped(asset);
    }
};


