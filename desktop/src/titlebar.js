document.body.dataset.platform = bar.platform;
const button = document.querySelector('#update');
button.addEventListener('click', () => bar.update());
bar.onState(({ colors, update, name }) => {
  document.documentElement.style.setProperty('--background', colors.background);
  document.documentElement.style.setProperty('--text', colors.text);
  document.querySelector('#name').textContent = name;
  button.hidden = !update;
  if (update) button.textContent = update;
});
