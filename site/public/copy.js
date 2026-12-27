// The copy buttons appear only where they work: without this file, the commands are text to select.
if (navigator.clipboard) {
  for (const button of document.querySelectorAll('.copy')) {
    const label = button.textContent;
    let back;
    button.hidden = false;
    button.addEventListener('click', async () => {
      await navigator.clipboard.writeText(button.parentElement.querySelector('code').textContent);
      button.textContent = button.dataset.done;
      clearTimeout(back);
      back = setTimeout(() => { button.textContent = label; }, 1800);
    });
  }
}
