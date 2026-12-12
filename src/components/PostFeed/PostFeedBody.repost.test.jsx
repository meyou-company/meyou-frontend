import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import PostFeedBody from './PostFeedBody';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: key => key }) }));
vi.mock('./RepostUi', () => ({ RepostEmbedLabel: () => null }));
vi.mock('../Lunmeyo/LunmeyoRichText', () => ({ default: ({ text }) => <span>{text}</span> }));
vi.mock('./PostFeedMedia', () => ({ default: ({ onOpenLightbox }) => <button onClick={() => onOpenLightbox?.([], 0)}>Photo</button> }));
vi.mock('./PostFeedMusicEmbed', () => ({ default: () => null }));

afterEach(cleanup);
const post = { id: 'repost-id', text: 'My comment', originalPostId: 'original-id', originalPost: { id: 'original-id', text: 'Original text', author: { firstName: 'Author' } } };
function LocationProbe() { const location = useLocation(); return <output data-testid="path">{location.pathname}</output>; }
function show(value = post, lightbox = vi.fn()) {
  render(<MemoryRouter initialEntries={['/first-page']}><LocationProbe /><PostFeedBody post={value} onOpenLightbox={lightbox} /></MemoryRouter>);
}
it('opens the original rather than the repost when its text is clicked', () => {
  show(); fireEvent.click(screen.getByText('Original text'));
  expect(screen.getByTestId('path').textContent).toBe('/post/original-id');
});
it('opens the original from its photo and from keyboard activation', () => {
  show(); fireEvent.click(screen.getByRole('button', { name: 'Photo' }));
  expect(screen.getByTestId('path').textContent).toBe('/post/original-id');
  cleanup(); show(); fireEvent.keyDown(screen.getByRole('link'), { key: 'Enter' });
  expect(screen.getByTestId('path').textContent).toBe('/post/original-id');
});
it('does not navigate when expanding text or clicking the repost comment', () => {
  show({ ...post, originalPost: { ...post.originalPost, text: 'Long original text '.repeat(30) } });
  fireEvent.click(screen.getByRole('button', { name: 'posts.readMore' }));
  fireEvent.click(screen.getByText('My comment'));
  expect(screen.getByTestId('path').textContent).toBe('/first-page');
});
it('keeps the lightbox behavior of regular posts', () => {
  const lightbox = vi.fn(); show({ id: 'regular', text: 'Regular post' }, lightbox);
  fireEvent.click(screen.getByRole('button', { name: 'Photo' }));
  expect(lightbox).toHaveBeenCalledOnce();
  expect(screen.getByTestId('path').textContent).toBe('/first-page');
});
