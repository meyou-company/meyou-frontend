import { resolve } from 'node:path';
import { compile } from 'sass';
import postcss from 'postcss';
import { expect, it } from 'vitest';
const css = postcss.parse(compile(resolve('src/components/Music/Music.scss')).css);
function values(selector, property) {
  const found = [];
  css.walkRules(selector, rule => rule.walkDecls(property, declaration => found.push(declaration.value)));
  return found;
}
it('keeps compact desktop tracks and single-column recommendations', () => {
  expect(values('.musicTrack__coverWrap', 'width').at(-1)).toBe('44px');
  expect(values('.musicTrack__title', 'font-size').at(-1)).toBe('15px');
  expect(values('.musicTrack', 'min-height').at(-1)).toBe('64px');
  expect(values('.music__layout--desktop.music__layout--forYou', 'grid-template-columns')).toContain('minmax(0, 1fr)');
});
it('allows the mobile title and upload action to wrap without horizontal overflow', () => {
  expect(values('.music__top', 'flex-wrap')).toContain('wrap');
  expect(values('.musicTrack__main', 'min-width')).toContain('0');
});
it('places the mobile player directly above the 64px bottom navigation', () => {
  expect(values('.musicPlayer--mobile', 'bottom').at(-1)).toBe('64px');
  expect(values('.musicPlayer--mobile', 'padding-bottom').at(-1)).toBe('0');
});
it('renders the white-source burger music icon dark by default with a dark-theme inversion', () => {
  const menu = postcss.parse(compile(resolve('src/components/BurgerMenu/BurgerMenu.scss')).css);
  const filters = [];
  menu.walkRules(rule => {
    if (rule.selector.includes('.profile-menu__icon--music')) rule.walkDecls('filter', declaration => filters.push(declaration.value));
  });
  expect(filters).toContain('brightness(0)');
  expect(filters).toContain('brightness(0) invert(1)');
});
