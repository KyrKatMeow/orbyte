const $ = selector => document.querySelector(selector);
let kind = 'screen', chosen = null, sources = [];

function draw() {
  for (const tab of document.querySelectorAll('[role=tab]')) tab.setAttribute('aria-selected', String(tab.dataset.kind === kind));
  const list = $('#list');
  list.replaceChildren();
  const visible = sources.filter(source => source.id.startsWith(kind + ':'));
  if (!visible.length) {
    const empty = document.createElement('p');
    empty.id = 'empty';
    empty.textContent = kind === 'screen' ? 'No screens found. Allow Orbyte to record the screen in your system settings, then open this again.' : 'No open windows found.';
    list.append(empty);
  }
  for (const source of visible) {
    const button = document.createElement('button'), image = document.createElement('img'), name = document.createElement('span');
    button.className = 'source';
    button.setAttribute('aria-pressed', String(chosen === source.id));
    image.src = source.image; image.alt = '';
    name.textContent = source.name; button.title = source.name;
    button.append(image, name);
    button.onclick = () => { chosen = source.id; for (const item of list.children) item.setAttribute('aria-pressed', String(item === button)); $('#share').disabled = false; };
    button.ondblclick = share;
    list.append(button);
  }
}
const share = () => chosen && picker.choose(chosen, $('#sound input').checked);
for (const tab of document.querySelectorAll('[role=tab]')) tab.onclick = () => { kind = tab.dataset.kind; chosen = null; $('#share').disabled = true; draw(); };
$('#share').onclick = share;
$('#cancel').onclick = () => picker.choose(null, false);
addEventListener('keydown', event => { if (event.key === 'Escape') picker.choose(null, false); });
picker.sources().then(result => { sources = result.sources; $('#sound').hidden = !result.sound; draw(); });
