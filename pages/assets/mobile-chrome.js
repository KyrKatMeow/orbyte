(() => {
    'use strict';
    if (!matchMedia('(max-width: 820px)').matches) return;
    const BUILD = 'r52-profile-posts-referral-promo';
    const root = document.documentElement;
    const body = document.body;
    const app = document.getElementById('app');
    if (!app || root.dataset.orbyteMobileR4 === '1')
        return;
    root.dataset.orbyteMobileR4 = '1';
    root.dataset.orbyteClient = 'mobile';
    void 0;
    const q = (selector, scope = document) => scope.querySelector(selector);
    const qa = (selector, scope = document) => [...scope.querySelectorAll(selector)];
    const icon = name => `<i data-lucide="${name}" aria-hidden="true"></i>`;
    const safeText = value => String(value ?? '');
    const activeTabs = ['servers', 'messages', 'friends', 'map', 'notifications', 'you'];
    let currentTab = 'servers';
    let returnTab = 'servers';
    let messageMode = 'dms';
    let mobileFriendsFilter = 'all';
    let friendSuggestions = null;
    let suggestionsLoading = false;
    let suggestionsError = '';
    let messageSearch = '';
    let renderFrame = 0;
    let lastSignature = '';
    function syncViewport() {
        const viewport = window.visualViewport;
        const height = Math.max(1, Math.round(viewport?.height || window.innerHeight || document.documentElement.clientHeight || 1));
        root.style.setProperty('--mob-vh', `${height}px`);
    }
    syncViewport();
    function mountChrome() {
        if (q('#mobileBottomNav'))
            return;
        app.insertAdjacentHTML('beforeend', `
      <section id="mobileMessagesPage" class="mobile-root-page" aria-label="Messages">
        <header class="mobile-page-header">
          <h1 id="mobileMessagesTitle">Messages</h1><span class="spacer"></span>
          <button id="mobileMessageRequestsBtn" class="mobile-circle-button" type="button" aria-label="Message requests">${icon('inbox')}</button>
          <button id="mobileNotificationsBtn" class="mobile-circle-button" type="button" aria-label="Notifications">${icon('bell')}</button>
          <button id="mobileFeedBtn" class="mobile-circle-button" type="button" aria-label="Feed" title="Feed">${icon('newspaper')}</button>
          <button id="mobileFriendsBtn" class="mobile-pill-button" type="button">${icon('users')}<span>Friends</span></button>
        </header>
        <label class="mobile-search">${icon('search')}<input id="mobileDmSearch" type="search" placeholder="Search" autocomplete="off"></label>
        <div id="mobileMessagesScroll" class="mobile-page-scroll"><div id="mobileDmList" class="mobile-dm-list"></div></div>
        <button id="mobileNewMessageBtn" class="mobile-message-fab" type="button">${icon('message-square-plus')}<span>Message</span></button>
      </section>
      <section id="mobileNotificationsPage" class="mobile-root-page" aria-label="Notifications">
        <header class="mobile-page-header"><h1>Notifications</h1><span class="spacer"></span><button id="mobileMarkReadBtn" class="mobile-pill-button" type="button">${icon('check-check')}<span>Mark read</span></button></header>
        <div class="mobile-page-scroll"><div id="mobileNotificationList" class="mobile-notification-list"></div></div>
      </section>
      <section id="mobileYouPage" class="mobile-root-page" aria-label="You">
        <div id="mobileYouScroll" class="mobile-page-scroll mobile-you-scroll"></div>
      </section>
      <nav id="mobileBottomNav" class="mobile-bottom-nav" aria-label="Main navigation">
        <button type="button" data-mobile-tab="servers">${icon('house')}<span>Servers</span></button>
        <button type="button" data-mobile-tab="friends">${icon('users')}<span>Friends</span><b id="mobileMessagesBadge" class="mobile-nav-badge hidden"></b></button>
        <button type="button" data-mobile-tab="map">${icon('map')}<span>Map</span></button>
        <button type="button" data-mobile-tab="you">${icon('circle-user-round')}<span>You</span></button>
      </nav>`);
        const channelPanel = q('.channel-panel');
        if (channelPanel && !q('#mobileServerHero')) {
            channelPanel.insertAdjacentHTML('afterbegin', `
        <section id="mobileServerHero" class="mobile-server-hero">
          <h1 id="mobileServerTitle" class="mobile-server-title">Servers</h1>
          <button id="mobileServerMore" class="mobile-server-more" type="button" aria-label="Server options">${icon('ellipsis')}</button>
        </section>
        <div id="mobileServerTools" class="mobile-server-tools">
          <button id="mobileServerSearch" class="mobile-server-search" type="button">${icon('search')}<span>Search</span></button>
          <button id="mobileServerActions" class="mobile-server-actions" type="button" aria-label="Server actions">${icon('user-plus')}</button>
        </div>`);
        }
        const chatHead = q('.chat-head');
        if (chatHead && !q('#mobileHeaderAvatar')) {
            const back = q('#mobileChannelsBtn', chatHead);
            back?.insertAdjacentHTML('afterend', '<div id="mobileHeaderAvatar" class="mobile-header-avatar"></div>');
        }
        qa('[data-mobile-tab]').forEach(button => button.addEventListener('click', () => switchTab(button.dataset.mobileTab)));
        q('#mobileDmSearch')?.addEventListener('input', event => { messageSearch = event.target.value.trim().toLowerCase(); renderMessagesPage(true); });
        q('#mobileFriendsBtn')?.addEventListener('click', () => {
            messageMode = messageMode === 'friends' ? 'dms' : 'friends';
            mobileFriendsFilter = 'all';
            renderMessagesPage(true);
        });
        q('#mobileMessageRequestsBtn')?.addEventListener('click', () => { messageMode = messageMode === 'requests' ? 'dms' : 'requests'; renderMessagesPage(true); });
        q('#mobileNotificationsBtn')?.addEventListener('click', () => switchTab('notifications'));
        q('#mobileFeedBtn')?.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            const feedNav = q('#mobileBottomNav [data-mobile-tab="feed"]');
            if (feedNav)
                feedNav.click();
            else {
                try {
                    if (typeof window.openFeedTab === 'function')
                        window.openFeedTab();
                }
                catch { }
            }
        });
        q('#mobileNewMessageBtn')?.addEventListener('click', () => {
            if (typeof openGroupPicker === 'function')
                openGroupPicker();
            else
                q('#addFriendOverlay')?.classList.remove('hidden');
        });
        q('#mobileMarkReadBtn')?.addEventListener('click', markAllNotificationsRead);
        q('#mobileServerSearch')?.addEventListener('click', () => q('#serverSearchBtn')?.click());
        q('#mobileServerMore')?.addEventListener('click', event => { event.stopPropagation(); openSelectedServerMenu(event.currentTarget); });
        q('#mobileServerActions')?.addEventListener('click', event => { event.stopPropagation(); openSelectedServerMenu(event.currentTarget); });
        const mobileBack = q('#mobileChannelsBtn');
        if (mobileBack) {
            mobileBack.onclick = event => { event.preventDefault(); event.stopPropagation(); closeMobileChat(); };
            mobileBack.innerHTML = icon('arrow-left');
            mobileBack.setAttribute('aria-label', 'Back');
        }
        q('#homeBtn')?.addEventListener('click', event => {
            if (!root.dataset.orbyteClient)
                return;
            event.preventDefault();
            event.stopImmediatePropagation();
            switchTab('messages');
        }, true);
        const boss = q('#bossFightBtn');
        boss?.addEventListener('click', event => {
            event.preventDefault();
            event.stopImmediatePropagation();
            openExternal('https://orbytechat.pages.dev/game');
        }, true);
        refreshIcons();
    }
    function refreshIcons() {
        try {
            if (typeof refreshLucide === 'function')
                refreshLucide();
            else if (window.lucide?.createIcons)
                window.lucide.createIcons();
        }
        catch { }
    }
    function media(value) {
        const source = safeText(value).trim();
        if (!source)
            return '';
        try {
            return typeof mediaUrl === 'function' ? mediaUrl(source) : source;
        }
        catch {
            return source;
        }
    }
    function setMobileAvatar(element, user) {
        if (!element)
            return;
        element.innerHTML = '';
        try {
            if (typeof setAvatar === 'function') {
                setAvatar(element, user || {});
                return;
            }
        }
        catch { }
        const url = media(user?.avatar_url);
        if (url) {
            const image = document.createElement('img');
            image.src = url;
            image.alt = '';
            image.onerror = () => { element.textContent = (user?.display_name || user?.username || '?').slice(0, 1).toUpperCase(); };
            element.appendChild(image);
        }
        else
            element.textContent = (user?.display_name || user?.username || '?').slice(0, 1).toUpperCase();
    }
    function username(user) {
        try {
            if (typeof formatOrbyteUsername === 'function')
                return formatOrbyteUsername(user || {});
        }
        catch { }
        return user?.username ? `@${user.username}` : '';
    }
    function relativeTime(value) {
        const raw = Number(value || 0);
        const timestamp = raw > 0 && raw < 1e12 ? raw * 1000 : raw;
        if (!timestamp)
            return '';
        const difference = Math.max(0, Date.now() - timestamp);
        if (difference < 60000)
            return 'now';
        if (difference < 3600000)
            return `${Math.floor(difference / 60000)}m`;
        if (difference < 86400000)
            return `${Math.floor(difference / 3600000)}h`;
        if (difference < 604800000)
            return `${Math.floor(difference / 86400000)}d`;
        try {
            return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        }
        catch {
            return '';
        }
    }
    function presenceFor(userId) {
        const value = state?.presence?.[userId];
        return safeText(value?.status || value || 'offline').toLowerCase();
    }
    function titleForDm(dm) {
        if (typeof dmTitle === 'function') {
            try {
                return dmTitle(dm);
            }
            catch { }
        }
        return dm?.name || dm?.display_name || dm?.username || 'Direct Message';
    }
    function switchTab(tab) {
        if (!activeTabs.includes(tab))
            tab = 'servers';
        currentTab = tab;
        body.classList.remove('mobile-chat-open', 'mobile-chat-dm', 'mobile-tab-servers', 'mobile-tab-messages', 'mobile-tab-notifications', 'mobile-tab-you', 'mobile-tab-feed', 'mobile-tab-map', 'mobile-channels-open');
        body.classList.add(`mobile-tab-${tab === 'friends' ? 'messages' : tab}`);
        qa('[data-mobile-tab]').forEach(button => button.classList.toggle('active', button.dataset.mobileTab === tab));
        if (tab === 'servers') {
            const serverId = state?.serverId || state?.servers?.[0]?.id || null;
            if (state) {
                state.mode = 'server';
                state.dmId = null;
            }
            if (serverId && typeof selectServer === 'function') {
                Promise.resolve(selectServer(serverId)).catch(() => { });
            }
            else {
                scheduleMobileRender(true);
            }
        }
        else if (tab === 'messages' || tab === 'friends') {
            messageMode = tab === 'friends' ? 'friends' : 'dms';
            renderMessagesPage(true);
        }
        else if (tab === 'map') window.orbyteMobileMap?.open();
        else if (tab === 'notifications')
            renderNotificationsPage(true);
        else if (tab === 'you')
            renderYouPage(true);
        updateNavBadges();
        refreshIcons();
    }
    function openMobileChat(origin) {
        returnTab = origin || (state?.mode === 'dm' ? 'messages' : 'servers');
        body.classList.remove('mobile-tab-servers', 'mobile-tab-messages', 'mobile-tab-notifications', 'mobile-tab-you', 'mobile-tab-feed', 'mobile-tab-map', 'mobile-channels-open');
        body.classList.add('mobile-chat-open');
        body.classList.toggle('mobile-chat-dm', state?.mode === 'dm');
        syncChatHeader();
        refreshIcons();
    }
    function closeMobileChat() {
        body.classList.remove('mobile-chat-open', 'mobile-chat-dm', 'mobile-channels-open');
        if (/^\/(?:channels|dms)\//.test(location.pathname)) {
            history.replaceState({ ...(history.state || {}), orbyteRoute: true }, '', '/');
        }
        switchTab(returnTab || (state?.mode === 'dm' ? 'messages' : 'servers'));
    }
    function syncChatHeader() {
        const avatar = q('#mobileHeaderAvatar');
        const kind = q('#channelKindIcon');
        const name = q('#channelName');
        if (state?.mode === 'dm') {
            const dm = state.dms?.find(item => String(item.id) === String(state.dmId));
            if (avatar)
                setMobileAvatar(avatar, dm || {});
            if (name && dm)
                name.textContent = titleForDm(dm);
            if (kind)
                kind.style.display = 'none';
            body.classList.add('mobile-chat-dm');
        }
        else {
            if (avatar)
                avatar.innerHTML = '';
            if (kind) {
                kind.style.display = '';
                kind.textContent = '#';
            }
            body.classList.remove('mobile-chat-dm');
        }
    }
    function openSelectedServerMenu(anchor) {
        const server = state?.servers?.find(item => String(item.id) === String(state.serverId));
        if (!server || typeof openServerContextMenu !== 'function')
            return;
        const rect = anchor.getBoundingClientRect();
        openServerContextMenu(Math.max(12, rect.right - 210), rect.bottom + 4, server);
    }
    function renderServerChrome() {
        const server = state?.servers?.find(item => String(item.id) === String(state.serverId));
        const hero = q('#mobileServerHero');
        const title = q('#mobileServerTitle');
        if (!hero || !title)
            return;
        title.textContent = server?.name || 'Your servers';
        const banner = media(server?.banner_url || server?.banner_image_url || server?.discovery_banner_url);
        hero.style.backgroundImage = banner
            ? `linear-gradient(to bottom,rgba(0,0,0,.02),rgba(0,0,0,.2)),url("${banner.replace(/"/g, '%22')}")`
            : '';
    }
    function renderMessagesPage(force = false) {
        const list = q('#mobileDmList');
        const title = q('#mobileMessagesTitle');
        const search = q('.mobile-search', q('#mobileMessagesPage'));
        const fab = q('#mobileNewMessageBtn');
        if (!list)
            return;
        const modeButton = q('#mobileFriendsBtn span');
        if (modeButton) modeButton.textContent = messageMode === 'friends' ? 'Messages' : 'Friends';
        if (messageMode === 'friends') {
            title.textContent = 'Friends';
            search?.classList.add('hidden');
            fab?.classList.add('hidden');
            list.className = 'mobile-friends-page';
            list.innerHTML = '';
            const toolbar = document.createElement('div');
            toolbar.className = 'mobile-friends-toolbar';
            const tabs = document.createElement('div');
            tabs.className = 'mobile-friends-tabs';
            const filters = [
                ['all', 'Friends', state?.friends?.length || 0],
                ['incoming', 'Requests', state?.friendRequests?.length || 0],
                ['messageRequests', 'Message requests', state?.messageRequests?.length || 0],
                ['pending', 'Sent', state?.sentFriendRequests?.length || 0],
                ['suggestions', 'Suggestions', 0]
            ];
            for (const [id, label, count] of filters) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'mobile-friends-tab' + (mobileFriendsFilter === id ? ' active' : '');
                button.textContent = count && id !== 'all' ? `${label} (${count})` : label;
                button.onclick = () => {
                    if (id === 'messageRequests') messageMode = 'requests';
                    else mobileFriendsFilter = id;
                    renderMessagesPage(true);
                };
                tabs.appendChild(button);
            }
            const add = document.createElement('button');
            add.type = 'button';
            add.className = 'mobile-friends-add';
            add.innerHTML = `${icon('user-plus')}<span>Add Friend</span>`;
            add.onclick = () => q('#addFriendOverlay')?.classList.remove('hidden');
            toolbar.append(tabs, add);
            list.appendChild(toolbar);
            const rows = document.createElement('div');
            rows.className = 'mobile-friends-list';
            if (mobileFriendsFilter === 'suggestions' && !friendSuggestions && !suggestionsLoading) {
                suggestionsLoading = true;
                api('/api/friends/suggestions').then(result => {
                    friendSuggestions = result.suggestions || result.users || [];
                    suggestionsError = '';
                }).catch(error => { suggestionsError = error.message || 'Could not load suggestions.'; friendSuggestions = []; })
                    .finally(() => { suggestionsLoading = false; if (currentTab === 'friends' && mobileFriendsFilter === 'suggestions') renderMessagesPage(true); });
            }
            const data = mobileFriendsFilter === 'incoming'
                ? (state?.friendRequests || [])
                : mobileFriendsFilter === 'pending'
                    ? (state?.sentFriendRequests || [])
                    : mobileFriendsFilter === 'suggestions'
                    ? (friendSuggestions || [])
                    : (state?.friends || []);
            if (!data.length) {
                const empty = document.createElement('div');
                empty.className = 'mobile-empty-state';
                empty.textContent = mobileFriendsFilter === 'incoming' ? 'No incoming friend requests.' : mobileFriendsFilter === 'pending' ? 'No pending friend requests.' : mobileFriendsFilter === 'suggestions' ? (suggestionsLoading ? 'Loading suggestions…' : suggestionsError || 'No suggestions right now.') : 'No friends yet.';
                rows.appendChild(empty);
            }
            for (const friend of data) {
                const row = document.createElement('article');
                row.className = 'mobile-friend-row';
                const avatar = document.createElement('div');
                avatar.className = 'mobile-dm-avatar';
                setMobileAvatar(avatar, friend);
                const copy = document.createElement('button');
                copy.type = 'button';
                copy.className = 'mobile-friend-copy';
                const strong = document.createElement('strong');
                strong.textContent = friend.display_name || friend.username || 'User';
                const handle = document.createElement('span');
                const tag = username(friend) || friend.username || '';
                handle.textContent = tag && !tag.startsWith('@') ? `@${tag}` : tag;
                copy.append(strong, handle);
                if (mobileFriendsFilter === 'suggestions' && Number(friend.mutual_friends || friend.mutual_friend_count || 0)) {
                    const mutual = document.createElement('span');
                    const count = Number(friend.mutual_friends || friend.mutual_friend_count);
                    mutual.textContent = `${count} mutual friend${count === 1 ? '' : 's'}`;
                    copy.appendChild(mutual);
                }
                copy.onclick = () => { try {
                    if (typeof showProfile === 'function')
                        showProfile(friend);
                }
                catch { } };
                const actions = document.createElement('div');
                actions.className = 'mobile-friend-actions';
                if (mobileFriendsFilter === 'incoming') {
                    const accept = document.createElement('button');
                    accept.type = 'button';
                    accept.className = 'mobile-friend-action accept';
                    accept.setAttribute('aria-label', 'Accept friend request');
                    accept.innerHTML = icon('check');
                    const decline = document.createElement('button');
                    decline.type = 'button';
                    decline.className = 'mobile-friend-action decline';
                    decline.setAttribute('aria-label', 'Decline friend request');
                    decline.innerHTML = icon('x');
                    const answer = async (action) => {
                        try {
                            if (typeof api === 'function')
                                await api(`/api/friends/requests/${encodeURIComponent(friend.id)}/${action}`, { method: 'POST' });
                            if (typeof refreshSocial === 'function')
                                await refreshSocial();
                            renderMessagesPage(true);
                            renderNotificationsPage(true);
                            updateNavBadges();
                        }
                        catch (error) {
                            try {
                                if (typeof toast === 'function')
                                    toast(error?.message || 'Could not update friend request');
                            }
                            catch { }
                        }
                    };
                    accept.onclick = () => answer('accept');
                    decline.onclick = () => answer('decline');
                    actions.append(accept, decline);
                }
                else if (mobileFriendsFilter === 'pending') {
                    const pending = document.createElement('span');
                    pending.className = 'mobile-friend-pending';
                    pending.textContent = 'Pending';
                    actions.appendChild(pending);
                }
                else if (mobileFriendsFilter === 'suggestions') {
                    const addFriend = document.createElement('button');
                    addFriend.type = 'button'; addFriend.className = 'mobile-friend-action accept';
                    addFriend.setAttribute('aria-label', `Add ${friend.display_name || friend.username || 'friend'}`);
                    addFriend.innerHTML = icon('user-plus');
                    addFriend.onclick = async () => {
                        addFriend.disabled = true;
                        try {
                            await api('/api/friends/requests', { method: 'POST', body: { user_id: friend.user_id || friend.id } });
                            friendSuggestions = (friendSuggestions || []).filter(item => (item.user_id || item.id) !== (friend.user_id || friend.id));
                            renderMessagesPage(true);
                            if (typeof toast === 'function') toast('Friend request sent');
                        } catch (error) { addFriend.disabled = false; if (typeof toast === 'function') toast(error.message || 'Could not send request'); }
                    };
                    actions.appendChild(addFriend);
                }
                else {
                    const message = document.createElement('button');
                    message.type = 'button';
                    message.className = 'mobile-friend-action message';
                    message.setAttribute('aria-label', 'Message');
                    message.innerHTML = icon('message-circle');
                    message.onclick = async () => {
                        try {
                            if (typeof api !== 'function')
                                return;
                            const result = await api('/api/dms', { method: 'POST', body: { user_id: friend.user_id || friend.id } });
                            if (typeof refreshSocial === 'function')
                                await refreshSocial();
                            if (typeof selectDm === 'function')
                                await selectDm(result.conversation_id);
                            openMobileChat('messages');
                        }
                        catch (error) {
                            try {
                                if (typeof toast === 'function')
                                    toast(error?.message || 'Could not open conversation');
                            }
                            catch { }
                        }
                    };
                    actions.appendChild(message);
                }
                row.append(avatar, copy, actions);
                rows.appendChild(row);
            }
            list.appendChild(rows);
            refreshIcons();
            return;
        }
        if (messageMode === 'requests') {
            title.textContent = 'Message Requests';
            search?.classList.add('hidden');
            fab?.classList.add('hidden');
            list.className = 'mobile-requests-list';
            list.innerHTML = '';
            const requests = state?.messageRequests || [];
            if (!requests.length)
                list.innerHTML = '<div class="mobile-empty-state">No message requests.</div>';
            for (const request of requests) {
                const card = document.createElement('article');
                card.className = 'mobile-request-card';
                const avatar = document.createElement('div');
                avatar.className = 'mobile-dm-avatar';
                setMobileAvatar(avatar, request);
                const copy = document.createElement('div');
                copy.className = 'mobile-dm-copy';
                copy.innerHTML = `<strong>${escapeHtml?.(request.display_name || request.username || 'User') || safeText(request.display_name || request.username || 'User')}</strong><div class="mobile-dm-preview"></div>`;
                q('.mobile-dm-preview', copy).textContent = request.last_message || 'Sent you a message request';
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = (window.OrbyteI18n?.t?.('dmPreview') || 'Preview');
                button.dataset.requestPreviewId = String(request.id || '');
                button.onclick = async () => {
                    try {
                        if (typeof selectDm === 'function')
                            await selectDm(request.id);
                        else if (typeof openMessageRequest === 'function')
                            await openMessageRequest(request);
                        openMobileChat('messages');
                    }
                    catch (error) {
                        try {
                            if (typeof toast === 'function')
                                toast(error?.message || 'Could not open this message request');
                        }
                        catch { }
                    }
                };
                card.append(avatar, copy, button);
                list.appendChild(card);
            }
            refreshIcons();
            return;
        }
        title.textContent = 'Messages';
        search?.classList.remove('hidden');
        fab?.classList.remove('hidden');
        list.className = 'mobile-dm-list';
        list.innerHTML = '';
        const dms = (state?.dms || []).filter(dm => {
            if (!messageSearch)
                return true;
            const haystack = `${titleForDm(dm)} ${dm?.username || ''} ${dm?.last_message || ''}`.toLowerCase();
            return haystack.includes(messageSearch);
        }).sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0));
        if (!dms.length)
            list.innerHTML = `<div class="mobile-empty-state">${messageSearch ? 'No conversations match your search.' : 'No direct messages yet.'}</div>`;
        for (const dm of dms) {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'mobile-dm-row';
            const avatar = document.createElement('div');
            avatar.className = 'mobile-dm-avatar';
            setMobileAvatar(avatar, dm);
            const dot = document.createElement('span');
            dot.className = `mobile-presence-dot ${presenceFor(dm.user_id)}`;
            avatar.appendChild(dot);
            const copy = document.createElement('div');
            copy.className = 'mobile-dm-copy';
            const strong = document.createElement('strong');
            strong.textContent = titleForDm(dm);
            const preview = document.createElement('div');
            preview.className = 'mobile-dm-preview';
            preview.textContent = dm.last_message || (Number(dm.member_count || 0) > 2 ? `${dm.member_count} members` : 'Start a conversation');
            copy.append(strong, preview);
            const meta = document.createElement('div');
            meta.className = 'mobile-dm-meta';
            meta.textContent = relativeTime(dm.updated_at);
            const unread = Number(dm.unread_count || 0);
            if (unread > 0) {
                const badge = document.createElement('span');
                badge.className = 'mobile-dm-unread';
                badge.textContent = unread > 99 ? '99+' : String(unread);
                meta.appendChild(badge);
            }
            row.append(avatar, copy, meta);
            row.onclick = async () => { if (typeof selectDm === 'function')
                await selectDm(dm.id); openMobileChat('messages'); };
            row.oncontextmenu = event => { event.preventDefault(); if (typeof openDmContextMenu === 'function')
                openDmContextMenu(event.clientX, event.clientY, dm); };
            list.appendChild(row);
        }
    }
    function notificationTitle(item) {
        return item?.title || item?.actor_display_name || item?.display_name || item?.server_name || 'New notification';
    }
    function notificationBody(item) {
        return item?.body || item?.content || item?.message_preview || item?.reason || (item?.channel_name ? `In #${item.channel_name}` : 'Open to view');
    }
    function renderNotificationsPage(force = false) {
        const list = q('#mobileNotificationList');
        if (!list)
            return;
        list.innerHTML = '';
        const friendRequests = [...(state?.friendRequests || [])];
        const items = [...(state?.notifications || [])].sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0));
        for (const request of friendRequests) {
            const row = document.createElement('article');
            row.className = 'mobile-notification-row mobile-friend-request-notification';
            const avatar = document.createElement('div');
            avatar.className = 'mobile-notification-avatar';
            setMobileAvatar(avatar, request);
            const copy = document.createElement('button');
            copy.type = 'button';
            copy.className = 'mobile-notification-copy mobile-friend-request-copy';
            const strong = document.createElement('strong');
            strong.textContent = request.display_name || request.username || 'Friend request';
            const paragraph = document.createElement('p');
            paragraph.textContent = 'Sent you a friend request';
            copy.append(strong, paragraph);
            copy.onclick = () => { try {
                if (typeof showProfile === 'function')
                    showProfile(request);
            }
            catch { } };
            const actions = document.createElement('div');
            actions.className = 'mobile-notification-friend-actions';
            const accept = document.createElement('button');
            accept.type = 'button';
            accept.className = 'mobile-notification-friend-action accept';
            accept.setAttribute('aria-label', 'Accept friend request');
            accept.innerHTML = icon('check');
            const decline = document.createElement('button');
            decline.type = 'button';
            decline.className = 'mobile-notification-friend-action decline';
            decline.setAttribute('aria-label', 'Decline friend request');
            decline.innerHTML = icon('x');
            const answer = async (action) => {
                try {
                    if (typeof api === 'function')
                        await api(`/api/friends/requests/${encodeURIComponent(request.id)}/${action}`, { method: 'POST' });
                    if (typeof refreshSocial === 'function')
                        await refreshSocial();
                    renderNotificationsPage(true);
                    updateNavBadges();
                    if (messageMode === 'friends')
                        renderMessagesPage(true);
                }
                catch (error) {
                    try {
                        if (typeof toast === 'function')
                            toast(error?.message || 'Could not update friend request');
                    }
                    catch { }
                }
            };
            accept.onclick = () => answer('accept');
            decline.onclick = () => answer('decline');
            actions.append(accept, decline);
            row.append(avatar, copy, actions);
            list.appendChild(row);
        }
        if (!items.length && !friendRequests.length)
            list.innerHTML = '<div class="mobile-empty-state"><strong>You’re all caught up.</strong><br>New mentions, friend requests, and activity will appear here.</div>';
        for (const item of items) {
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'mobile-notification-row';
            const avatar = document.createElement('div');
            avatar.className = 'mobile-notification-avatar';
            setMobileAvatar(avatar, { display_name: notificationTitle(item), avatar_url: item.actor_avatar_url || item.avatar_url });
            const copy = document.createElement('div');
            copy.className = 'mobile-notification-copy';
            const strong = document.createElement('strong');
            strong.textContent = notificationTitle(item);
            const paragraph = document.createElement('p');
            paragraph.textContent = notificationBody(item);
            copy.append(strong, paragraph);
            const time = document.createElement('span');
            time.className = 'mobile-notification-time';
            time.textContent = relativeTime(item.created_at);
            row.append(avatar, copy, time);
            row.onclick = async () => {
                if (item.dm_id && typeof selectDm === 'function') {
                    await selectDm(item.dm_id);
                    openMobileChat('messages');
                    return;
                }
                if (item.server_id && typeof selectServer === 'function') {
                    await selectServer(item.server_id);
                    if (item.channel_id && typeof selectChannel === 'function')
                        await selectChannel(item.channel_id);
                    openMobileChat('servers');
                }
            };
            list.appendChild(row);
        }
    }
    async function markAllNotificationsRead() {
        try {
            if (typeof api === 'function')
                await api('/api/notifications/read', { method: 'POST', body: { all: true } });
        }
        catch { }
        if (state) {
            state.notifications = [];
            state.notificationIds = new Set();
        }
        renderNotificationsPage(true);
        updateNavBadges();
        try {
            if (typeof renderShell === 'function')
                renderShell();
        }
        catch { }
    }
    function renderYouPage(force = false) {
        const wrap = q('#mobileYouScroll');
        if (!wrap)
            return;
        const me = state?.me || {};
        wrap.innerHTML = `
      <section id="mobileYouHero" class="mobile-you-hero">
        <button id="mobileYouSettings" class="mobile-you-settings" type="button" aria-label="Settings">${icon('settings')}</button>
        <div class="mobile-you-avatar-wrap"><div id="mobileYouAvatar" class="mobile-you-avatar"></div><span class="mobile-you-status"></span></div>
        <div id="mobileYouBadges" class="mobile-you-badges"></div>
      </section>
      <section class="mobile-you-card">
        <h2 id="mobileYouName"></h2><div id="mobileYouHandle" class="mobile-you-handle"></div>
        <div class="mobile-you-label">About Me</div><div id="mobileYouAbout" class="mobile-you-about"></div>
        <div class="mobile-you-label">Orbyte Member Since</div><div id="mobileYouSince" class="mobile-you-about"></div>
        <div class="mobile-you-actions"><button id="mobileEditProfile" type="button">Edit Profile</button></div>
      </section>
      <section class="mobile-you-card"><div id="mobileFriendsRow" class="mobile-friends-row"><strong>Your Friends</strong><div id="mobileFriendStack" class="mobile-friend-stack"></div>${icon('chevron-right')}</div></section>`;
        const hero = q('#mobileYouHero');
        const banner = media(me.banner_image_url);
        const ownThemeEnabled = me.profile_theme_enabled === undefined || me.profile_theme_enabled === null || Number(me.profile_theme_enabled) !== 0;
        hero.classList.toggle('orbyte-profile-theme-disabled', !ownThemeEnabled);
        if (banner)
            hero.style.backgroundImage = `linear-gradient(to bottom,rgba(0,0,0,.03),rgba(0,0,0,.18)),url("${banner.replace(/"/g, '%22')}")`;
        else if (ownThemeEnabled)
            hero.style.backgroundImage = `linear-gradient(${Number(me.profile_gradient_angle || 135)}deg,${me.banner_color_1 || 'var(--brand)'},${me.banner_color_2 || '#55df9a'})`;
        else {
            hero.style.backgroundImage = 'none';
            hero.style.backgroundColor = 'var(--bg-2)';
        }
        setMobileAvatar(q('#mobileYouAvatar'), me);
        q('#mobileYouName').textContent = me.display_name || me.username || 'You';
        q('#mobileYouHandle').textContent = username(me);
        q('#mobileYouAbout').textContent = me.about || 'Tell people a little about yourself.';
        const created = Number(me.created_at || me.member_since || 0);
        q('#mobileYouSince').textContent = created ? new Date(created < 1e12 ? created * 1000 : created).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'Member of Orbyte';
        const badges = q('#mobileYouBadges');
        try {
            if (typeof renderBadges === 'function') {
                const temp = document.createElement('div');
                temp.className = 'profile-badges';
                renderBadges(me).forEach?.(x => temp.appendChild(x));
            }
        }
        catch { }
        const badgeValues = [...(Array.isArray(me.badges) ? me.badges : []), ...(Array.isArray(me.earned_badges) ? me.earned_badges : [])];
        [...new Set(badgeValues.map(value => typeof value === 'string' ? value : value?.badge || value?.name).filter(Boolean))].slice(0, 7).forEach(name => {
            const span = document.createElement('span');
            span.className = 'profile-badge';
            span.title = name;
            const image = document.createElement('img');
            image.src = `https://orbytechat.pages.dev/assets/badges/${encodeURIComponent(name)}.png`;
            image.alt = name;
            image.onerror = () => span.remove();
            span.appendChild(image);
            badges.appendChild(span);
        });
        const stack = q('#mobileFriendStack');
        (state?.friends || []).slice(0, 5).forEach(friend => { const av = document.createElement('div'); av.className = 'mobile-friend-avatar'; setMobileAvatar(av, friend); stack.appendChild(av); });
        q('#mobileYouSettings').onclick = () => q('#settingsBtn')?.click();
        q('#mobileEditProfile').onclick = () => { q('#settingsBtn')?.click(); setTimeout(() => q('[data-settings-page="profilePage"]')?.click(), 70); };
        q('#mobileFriendsRow').onclick = () => switchTab('messages');
        const mobileRole = (typeof accountRoleOf === 'function' ? accountRoleOf(me) : String(me.account_role || me.role || '').toLowerCase());
        if (['owner', 'admin', 'moderator'].includes(mobileRole)) {
            const adminCard = document.createElement('section');
            adminCard.className = 'mobile-you-card r415-mobile-admin-card';
            adminCard.innerHTML = `<button id="mobileAdminEntry" class="r415-mobile-admin-entry" type="button"><span class="r415-mobile-admin-icon">${icon('shield-check')}</span><span class="r415-mobile-admin-copy"><strong>Administration</strong><small>Reports, appeals, users and moderation</small></span>${icon('chevron-right')}</button>`;
            wrap.appendChild(adminCard);
            q('#mobileAdminEntry', adminCard).onclick = () => {
                const admin = q('#adminBtn');
                if (admin) {
                    admin.click();
                    requestAnimationFrame(() => window.orbytePrepareMobileAdmin?.());
                }
            };
        }
        refreshIcons();
    }
    function updateNavBadges() {
        const messageCount = (state?.dms || []).reduce((sum, item) => sum + Number(item.unread_count || 0), 0) + (state?.messageRequests?.length || 0);
        const notificationCount = (state?.notifications?.length || 0) + (state?.friendRequests?.length || 0);
        const set = (id, count) => { const node = q(id); if (!node)
            return; node.classList.toggle('hidden', !count); node.textContent = count > 99 ? '99+' : String(count || ''); };
        set('#mobileMessagesBadge', messageCount);
        set('#mobileNotificationsBadge', notificationCount);
    }
    function signature() {
        const server = state?.servers?.find(item => String(item.id) === String(state?.serverId));
        return JSON.stringify({
            tab: currentTab, mode: state?.mode, server: state?.serverId, channel: state?.channelId, dm: state?.dmId,
            serverName: server?.name, banner: server?.banner_url,
            dms: (state?.dms || []).map(x => [x.id, x.updated_at, x.unread_count, x.last_message, x.avatar_url, x.display_name]),
            notifications: (state?.notifications || []).map(x => [x.id, x.created_at]),
            friendRequests: (state?.friendRequests || []).map(x => [x.id, x.user_id, x.display_name, x.username, x.avatar_url]),
            sentFriendRequests: (state?.sentFriendRequests || []).map(x => [x.id, x.user_id, x.display_name, x.username, x.avatar_url]),
            me: [state?.me?.id, state?.me?.display_name, state?.me?.avatar_url, state?.me?.banner_image_url, state?.me?.about, state?.me?.badges, state?.me?.profile_theme_enabled],
            friends: (state?.friends || []).map(x => [x.id, x.avatar_url])
        });
    }
    function scheduleMobileRender(force = false) {
        cancelAnimationFrame(renderFrame);
        renderFrame = requestAnimationFrame(() => {
            const next = signature();
            if (!force && next === lastSignature)
                return;
            lastSignature = next;
            renderServerChrome();
            if (currentTab === 'messages' || currentTab === 'friends')
                renderMessagesPage(force);
            if (currentTab === 'notifications')
                renderNotificationsPage(force);
            if (currentTab === 'you')
                renderYouPage(force);
            if (body.classList.contains('mobile-chat-open'))
                syncChatHeader();
            updateNavBadges();
            refreshIcons();
        });
    }
    function wrapAsync(name, after) {
        const original = window[name];
        if (typeof original !== 'function' || original.__mobileR4Wrapped)
            return;
        const wrapped = async function (...args) { const result = await original.apply(this, args); try {
            await after(...args);
        }
        catch (error) {
            console.warn(`[Orbyte Mobile] ${name} UI sync failed`, error);
        } return result; };
        wrapped.__mobileR4Wrapped = true;
        try {
            window[name] = wrapped;
        }
        catch { }
    }
    function wrapSync(name, after) {
        const original = window[name];
        if (typeof original !== 'function' || original.__mobileR4Wrapped)
            return;
        const wrapped = function (...args) { const result = original.apply(this, args); try {
            after(...args);
        }
        catch { } return result; };
        wrapped.__mobileR4Wrapped = true;
        try {
            window[name] = wrapped;
        }
        catch { }
    }
    async function openExternal(url) {
        try {
            const browser = window.Capacitor?.Plugins?.Browser;
            if (browser?.open) {
                await browser.open({ url, presentationStyle: 'popover' });
                return;
            }
        }
        catch { }
        try {
            const appLauncher = window.Capacitor?.Plugins?.AppLauncher;
            if (appLauncher?.openUrl) {
                await appLauncher.openUrl({ url });
                return;
            }
        }
        catch { }
        const opened = window.open(url, '_blank', 'noopener,noreferrer');
        if (!opened)
            location.href = url;
    }
    mountChrome();
    window.orbyteAdaptiveOpenMessages = () => switchTab('messages');
    wrapAsync('selectServer', async () => { currentTab = 'servers'; returnTab = 'servers'; body.classList.remove('mobile-chat-open', 'mobile-chat-dm'); body.classList.add('mobile-tab-servers'); scheduleMobileRender(true); });
    wrapAsync('selectChannel', async () => { openMobileChat('servers'); scheduleMobileRender(true); });
    wrapAsync('selectDm', async () => { openMobileChat('messages'); scheduleMobileRender(true); });
    wrapSync('renderShell', () => scheduleMobileRender());
    wrapSync('applyBootstrapData', () => scheduleMobileRender(true));
    try {
        if (typeof refreshSocial === 'function')
            wrapAsync('refreshSocial', async () => scheduleMobileRender(true));
    }
    catch { }
    setTimeout(() => {
        wrapAsync('selectServer', async () => { currentTab = 'servers'; returnTab = 'servers'; body.classList.remove('mobile-chat-open', 'mobile-chat-dm'); body.classList.add('mobile-tab-servers'); scheduleMobileRender(true); });
        wrapAsync('selectChannel', async () => { openMobileChat('servers'); scheduleMobileRender(true); });
        wrapAsync('selectDm', async () => { openMobileChat('messages'); scheduleMobileRender(true); });
    }, 900);
    document.addEventListener('visibilitychange', () => { if (!document.hidden)
        scheduleMobileRender(true); }, { passive: true });
    window.addEventListener('pageshow', () => scheduleMobileRender(true), { passive: true });
    const lightweightMonitor = setInterval(() => { if (!document.hidden)
        scheduleMobileRender(false); }, 2500);
    window.addEventListener('pagehide', () => clearInterval(lightweightMonitor), { once: true });
    switchTab('servers');
    scheduleMobileRender(true);
})();
