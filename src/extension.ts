import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { GalleryPanel } from './galleryPanel';

const IMAGE_EXTENSIONS = new Set(['.svg', '.png', '.jpg', '.jpeg', '.webp']);

export function activate(context: vscode.ExtensionContext) {
  const disposable = vscode.commands.registerCommand(
    'svgGallery.open',
    async (uri?: vscode.Uri) => {
      let folderUri = uri;

      if (!folderUri) {
        const selected = await vscode.window.showOpenDialog({
          canSelectFolders: true,
          canSelectFiles: false,
          canSelectMany: false,
          openLabel: 'Open Image Gallery',
        });
        if (!selected || !selected.length) {
          return;
        }
        folderUri = selected[0];
      }

      const imageFiles = scanImageFiles(folderUri.fsPath);
      if (!imageFiles.length) {
        vscode.window.showInformationMessage('No image files found in this folder.');
        return;
      }

      GalleryPanel.createOrShow(context, folderUri, imageFiles);
    }
  );

  context.subscriptions.push(disposable);
}

function scanImageFiles(dir: string): string[] {
  const results: string[] = [];
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const ext = path.extname(entry.name).toLowerCase();
      if (entry.isFile() && IMAGE_EXTENSIONS.has(ext)) {
        results.push(path.join(dir, entry.name));
      }
    }
  } catch {
    // ignore permission errors
  }
  results.sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
  return results;
}

export function deactivate() {}
