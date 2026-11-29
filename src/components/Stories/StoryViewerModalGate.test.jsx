import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import StoryViewerModalGate from './StoryViewerModalGate';

const modalPropsSpy = vi.fn(() => <div data-testid="story-viewer-modal" />);

vi.mock('./StoryViewerModal', () => ({
  default: (props) => modalPropsSpy(props),
}));

describe('StoryViewerModalGate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not load modal chunk before first open', () => {
    render(<StoryViewerModalGate isOpen={false} groups={[]} onClose={() => {}} />);
    expect(screen.queryByTestId('story-viewer-modal')).toBeNull();
    expect(modalPropsSpy).not.toHaveBeenCalled();
  });

  it('loads modal when opened', async () => {
    render(
      <StoryViewerModalGate isOpen groups={[]} currentUserId="u1" onClose={() => {}} />,
    );
    await waitFor(() => {
      expect(screen.queryByTestId('story-viewer-modal')).not.toBeNull();
    });
    expect(modalPropsSpy).toHaveBeenCalled();
  });
});