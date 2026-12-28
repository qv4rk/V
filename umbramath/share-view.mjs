export function shareURL(snapshot, current = location.href) {
  const url = new URL(new URL(current).pathname, current);
  if (snapshot.tool !== 'orrery') url.searchParams.set('tool', snapshot.tool);
  if (snapshot.focus) url.searchParams.set('focus', snapshot.focus);
  url.hash = new URLSearchParams({view: JSON.stringify(snapshot)});
  return url.href;
}

export function readSharedView(hash) {
  try {
    const text = new URLSearchParams(hash.slice(1)).get('view');
    if (!text || text.length > 12000) return null;
    const view = JSON.parse(text);
    return view?.version === 1 && ['orrery','birth','eclipses','sculpt'].includes(view.tool) &&
      Number.isFinite(view.jd) && Math.abs(view.jd - 2440587.5) < 100000000 ? view : null;
  } catch {
    return null;
  }
}

export function mountShareView(dialog, capture) {
  const field = dialog.querySelector('input');
  const status = dialog.querySelector('output');
  const copy = dialog.querySelector('[data-copy]');
  const native = dialog.querySelector('[data-native]');
  const tip = dialog.querySelector('[data-birth-privacy]');
  native.hidden = !navigator.share;
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent = 'Link copied.';
    } catch {
      field.select();
      status.textContent = 'Copy the selected link.';
    }
  };
  native.onclick = async () => {
    try {
      await navigator.share({title: 'FeistTech Orrery', url: field.value});
    } catch (error) {
      if (error.name !== 'AbortError') status.textContent = 'Use Copy link to share this view.';
    }
  };
  return () => {
    const snapshot = capture();
    field.value = shareURL(snapshot);
    status.textContent = '';
    tip.hidden = !(snapshot.birth?.date || snapshot.birth?.place);
    dialog.showModal();
  };
}
