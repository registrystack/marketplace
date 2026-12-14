import { matchesPack, searchTerms } from '../lib/search.mjs';
import collections from '../../data/collections.json';

// Preserve family bookmarks carried over by the main site's starter redirects.
const family = location.hash.slice(1);
if (collections.some(collection => collection.key === family)) location.replace('/collections/' + family + '/');

const grid = document.querySelector('#mp-pack-grid');
const search = document.querySelector('#mp-search');
if (grid && search) {
  const status = document.querySelector('#mp-search-status');
  const jump = document.querySelector('[data-jump-results]');
  const clear = document.querySelector('[data-clear-search]');
  const filters = document.querySelectorAll('[data-filter]');
  const groups = [...grid.querySelectorAll('[data-group]')].map(group => ({
    group,
    cards: [...group.querySelectorAll('[data-free-pack]')].map(card => ({
      card,
      terms: searchTerms(card.dataset.freePack, card.querySelector('[data-pack]').textContent,
        card.querySelector('.mp-card-description').textContent + ' ' + (card.querySelector('.mp-card-extras')?.textContent || '')),
    })),
  }));
  let filter = 'all';
  const firstResult = () => grid.querySelector('[data-free-pack]:not([hidden]) [data-pack]');

  function update() {
    let count = 0;
    const query = search.value.trim();
    for (const { group, cards } of groups) {
      let visible = 0;
      for (const { card, terms } of cards) {
        card.hidden = (filter !== 'all' && group.dataset.group !== filter) || !matchesPack(terms, query);
        if (!card.hidden) visible++;
      }
      group.hidden = visible === 0;
      count += visible;
    }
    status.textContent = count ? count + ' matching free ' + (count === 1 ? 'pack' : 'packs') : 'No packs match this search.';
    jump.hidden = !count;
    const active = Boolean(query) || filter !== 'all';
    clear.hidden = !active;
    document.querySelector('.mp-collection-browse').hidden = active;
    document.querySelector('#mp-premium-section').hidden = active;
    document.querySelector('.mp-legacy-hint').hidden = !/social[\s-]+registry/i.test(query) || !count;
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.filter === filter));
  }

  function jumpToResults() {
    const link = firstResult();
    if (!link) return;
    link.focus({ preventScroll: true });
    link.closest('article').scrollIntoView({ block: 'start' });
  }

  function changeFilter(next) {
    filter = next;
    history.replaceState({ filter }, '');
    update();
  }

  search.addEventListener('input', () => {
    if (history.state?.href) history.replaceState({ filter }, '');
    update();
  });
  search.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      jumpToResults();
    }
  });
  jump.addEventListener('click', jumpToResults);
  for (const button of filters) button.addEventListener('click', () => changeFilter(button.dataset.filter));
  clear.addEventListener('click', () => {
    search.value = '';
    changeFilter('all');
    search.focus();
  });

  // The browser owns the search input. Remember only public controls and card position.
  grid.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    history.replaceState({ filter, href: link.getAttribute('href'), top: link.getBoundingClientRect().top }, '');
  });
  function restore() {
    const { filter: saved, href, top } = history.state || {};
    filter = saved || 'all';
    update();
    if (!href) return;
    const link = [...grid.querySelectorAll('a')].find(a => a.getAttribute('href') === href);
    if (!link?.getClientRects().length) return;
    link.focus({ preventScroll: true });
    window.scrollBy(0, link.getBoundingClientRect().top - top);
  }
  // History traversal may restore form values after pageshow, including without a cached document.
  window.addEventListener('pageshow', () => setTimeout(restore, 0));
  document.querySelector('.mp-search').hidden = false;
  document.querySelector('.mp-task-choices').hidden = false;
  update();
}
