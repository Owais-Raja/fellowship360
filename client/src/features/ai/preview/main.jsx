// Mounts the dev-only panel preview. Open http://localhost:5173/src/features/ai/preview/index.html
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../index.css';
import { PanelPreview } from './PanelPreview.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <PanelPreview />
  </StrictMode>
);
