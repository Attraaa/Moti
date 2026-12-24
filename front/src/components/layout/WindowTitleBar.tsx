import type { ReactNode } from 'react';
import './windowTitleBar.css';

/**
 * The desktop app's top row under the native caption buttons, for moving the window. It has no icon or title since
 * 2026-12-02. With `children` (the sidebar's open button) it also shows in a browser, which has no caption buttons.
 */
export default function WindowTitleBar({ children }: { children?: ReactNode }) {
  if (!window.motiWindow && !children) return null;
  return <div className="window-titlebar">{children}</div>;
}
