import { createBrowserRouter } from 'react-router-dom';
import { MainLayout } from '../layouts/MainLayout';
import { UploadPage } from '../pages/UploadPage';
import { CardViewPage } from '../pages/CardViewPage';
import { DrawPage } from '../pages/DrawPage';
import { LibraryPage } from '../pages/LibraryPage';
import { ImportPage } from '../pages/ImportPage';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <MainLayout />,
    children: [
      { index: true, element: <UploadPage /> },
      { path: 'upload', element: <UploadPage /> },
      { path: 'cards/:publicKey', element: <CardViewPage /> },
      { path: 'draw', element: <DrawPage /> },
      { path: 'library', element: <LibraryPage /> },
      { path: 'import', element: <ImportPage /> },
    ],
  },
]);
