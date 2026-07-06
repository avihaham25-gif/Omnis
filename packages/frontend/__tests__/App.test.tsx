import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from '../src/App';

describe('App', () => {
  it('should render the main heading in the header', () => {
    render(<App />);
    expect(screen.getByText('שיח בין רעיונות')).toBeInTheDocument();
  });

  it('should render navigation links', () => {
    render(<App />);
    // The nav link is inside the <nav> element; use getAllByText since
    // the heatmap page also renders an h1 with 'מפת חום'.
    const heatmapLinks = screen.getAllByText('מפת חום');
    expect(heatmapLinks.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('חדרי דיון')).toBeInTheDocument();
    expect(screen.getByText('מאגר הידע')).toBeInTheDocument();
  });

  it('should render the heatmap page by default', () => {
    render(<App />);
    // Real heatmap page shows the loading/empty state from HeatmapCanvas
    expect(screen.getByText('טוען נתוני מפת חום...')).toBeInTheDocument();
  });

  it('should render 5 reputation stars via ReputationBar', () => {
    const { container } = render(<App />);
    // ReputationBar renders div.reputation-star-glow bubbles instead of the old placeholders
    const stars = container.querySelectorAll('.reputation-star-glow');
    expect(stars.length).toBe(5);
  });

  it('should have a sticky header with navigation', () => {
    const { container } = render(<App />);
    const header = container.querySelector('header');
    expect(header).toBeInTheDocument();
    expect(header?.className).toContain('sticky');
  });

  it('should render a main content area', () => {
    const { container } = render(<App />);
    const main = container.querySelector('main');
    expect(main).toBeInTheDocument();
  });
});
