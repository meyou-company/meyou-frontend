import { resolve } from 'node:path';
import { compile } from 'sass';
import postcss from 'postcss';
import { expect, it } from 'vitest';

function stylesheet(path) { return postcss.parse(compile(resolve(path)).css); }
function values(css, selector, property) {
  const found = [];
  css.walkRules(selector, rule => rule.walkDecls(property, declaration => found.push(declaration.value)));
  return found;
}
it('sets explicit guest button contrast and global dark-theme selectors in the CSS module', () => {
  const css = stylesheet('src/pages/Profile/Profile.module.scss');
  expect(values(css, '.guestPreviewBanner__exit', 'color')).toContain('#1a1a1a');
  let darkButton;
  css.walkRules(rule => {
    if (rule.selector.includes(':global(body.dark) .guestPreviewBanner__exit') &&
        rule.selector.includes(":global(html[data-theme='dark']) .guestPreviewBanner__exit")) darkButton = rule;
  });
  expect(darkButton).toBeTruthy();
});
it('anchors the reaction picker below messages and reserves space while visible', () => {
  const css = stylesheet('src/components/Messages/MessageBubble.scss');
  expect(values(css, '.msgBubbleRow__reactions', 'bottom')).toContain('0');
  expect(values(css, '.msgBubbleRow__reactions', 'top')).toEqual([]);
  expect(values(css, '.msgBubbleRow__hoverZone.is-reactions-visible', 'margin-bottom')).toContain('0');
});
it('contains search filter scrolling and sizes it using the visible viewport', () => {
  const css = stylesheet('src/components/Explore/SearchFilterModal.scss');
  expect(values(css, '.search-filter__body', 'overscroll-behavior')).toContain('contain');
  expect(values(css, '.search-filter-wrap', 'max-height').every(value => value.includes('100dvh'))).toBe(true);
});

it('removes the profile-form gradient and focus glow from nested search interest wrappers', () => {
  const css = stylesheet('src/components/Explore/SearchFilterModal.scss');
  const selector = '.search-filter .select-wrap--compact .field__wrap.select-wrap';
  expect(values(css, selector, 'background')).toContain('transparent');
  expect(values(css, selector, 'box-shadow')).toContain('none');
  expect(values(css, selector, 'border-radius')).toContain('12px');
});
