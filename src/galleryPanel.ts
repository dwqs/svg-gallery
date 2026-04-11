import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { optimize } from 'svgo';

interface ImageFileInfo {
  name: string;
  webviewUri: string;
  fsPath: string;
}

export class GalleryPanel {
  private static currentPanel: GalleryPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly extensionContext: vscode.ExtensionContext;
  private disposables: vscode.Disposable[] = [];

  static createOrShow(
    context: vscode.ExtensionContext,
    folderUri: vscode.Uri,
    imageFiles: string[]
  ) {
    const folderName = path.basename(folderUri.fsPath);

    if (GalleryPanel.currentPanel) {
      GalleryPanel.currentPanel.panel.reveal(vscode.ViewColumn.One);
      GalleryPanel.currentPanel.update(folderUri, imageFiles, folderName);
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'svgGallery',
      `Image Gallery — ${folderName}`,
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots: [folderUri, vscode.Uri.file(path.join(context.extensionPath, 'src', 'webview'))],
        retainContextWhenHidden: true,
      }
    );

    GalleryPanel.currentPanel = new GalleryPanel(panel, context);
    GalleryPanel.currentPanel.update(folderUri, imageFiles, folderName);
  }

  private constructor(panel: vscode.WebviewPanel, context: vscode.ExtensionContext) {
    this.panel = panel;
    this.extensionContext = context;

    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);

    this.panel.webview.onDidReceiveMessage(
      (message) => this.handleMessage(message),
      null,
      this.disposables
    );
  }

  private update(folderUri: vscode.Uri, imageFiles: string[], folderName: string) {
    const webview = this.panel.webview;
    this.panel.title = `Image Gallery — ${folderName}`;

    const imageDataList: ImageFileInfo[] = imageFiles.map((fsPath) => ({
      name: path.basename(fsPath),
      webviewUri: webview.asWebviewUri(vscode.Uri.file(fsPath)).toString(),
      fsPath,
    }));

    const cssUri = webview
      .asWebviewUri(
        vscode.Uri.file(path.join(this.extensionContext.extensionPath, 'src', 'webview', 'gallery.css'))
      )
      .toString();

    const jsUri = webview
      .asWebviewUri(
        vscode.Uri.file(path.join(this.extensionContext.extensionPath, 'src', 'webview', 'gallery.js'))
      )
      .toString();

    webview.html = this.getHtml(cssUri, jsUri, imageDataList);
  }

  private getHtml(cssUri: string, jsUri: string, imageData: ImageFileInfo[]): string {
    const htmlPath = path.join(this.extensionContext.extensionPath, 'src', 'webview', 'gallery.html');
    let html = fs.readFileSync(htmlPath, 'utf-8');
    html = html.replace('{{CSS_URI}}', cssUri);
    html = html.replace('{{JS_URI}}', jsUri);
    html = html.replace('\'{{IMAGE_DATA}}\'', JSON.stringify(imageData));
    return html;
  }

  private async handleMessage(message: { type: string; value: string }) {
    switch (message.type) {
      case 'copyPath':
        await vscode.env.clipboard.writeText(message.value);
        this.sendToast(`Copied path: ${message.value}`);
        break;
      case 'copyName':
        await vscode.env.clipboard.writeText(message.value);
        this.sendToast(`Copied: ${message.value}`);
        break;
      case 'openSource':
        try {
          const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(message.value));
          await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
        } catch {
          await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(message.value));
        }
        break;
      case 'openFile':
        await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(message.value));
        break;
      case 'compressSvg':
        await this.compressSvg(message.value);
        break;
      case 'batchCompressSvg':
        await this.batchCompressSvg(JSON.parse(message.value));
        break;
    }
  }

  private async compressSvg(filePath: string) {
    try {
      const originalContent = fs.readFileSync(filePath, 'utf-8');
      const originalSize = Buffer.byteLength(originalContent, 'utf-8');

      const result = optimize(originalContent, {
        multipass: true,
      });

      const optimizedSize = Buffer.byteLength(result.data, 'utf-8');

      if (optimizedSize >= originalSize) {
        this.sendToast(`${path.basename(filePath)} is already optimized (${this.formatBytes(originalSize)})`);
        return;
      }

      const saved = originalSize - optimizedSize;
      const percent = ((saved / originalSize) * 100).toFixed(1);

      fs.writeFileSync(filePath, result.data, 'utf-8');
      this.sendToast(
        `Compressed ${path.basename(filePath)}: ${this.formatBytes(originalSize)} → ${this.formatBytes(optimizedSize)} (−${percent}%)`
      );
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      vscode.window.showErrorMessage(`SVGO compression failed: ${errorMessage}`);
    }
  }

  private async batchCompressSvg(filePaths: string[]) {
    let compressed = 0;
    let skipped = 0;
    let totalSaved = 0;

    for (const filePath of filePaths) {
      try {
        const original = fs.readFileSync(filePath, 'utf-8');
        const originalSize = Buffer.byteLength(original, 'utf-8');
        const result = optimize(original, { multipass: true });
        const optimizedSize = Buffer.byteLength(result.data, 'utf-8');

        if (optimizedSize < originalSize) {
          fs.writeFileSync(filePath, result.data, 'utf-8');
          totalSaved += originalSize - optimizedSize;
          compressed++;
        } else {
          skipped++;
        }
      } catch {
        skipped++;
      }
    }

    const msg = compressed > 0
      ? `Batch done: ${compressed} compressed, ${skipped} skipped, saved ${this.formatBytes(totalSaved)} total`
      : `Batch done: all ${filePaths.length} SVGs are already optimized`;

    this.sendToast(msg);
    this.panel.webview.postMessage({ type: 'batchDone' });
  }

  private formatBytes(bytes: number): string {
    if (bytes < 1024) { return bytes + ' B'; }
    return (bytes / 1024).toFixed(1) + ' KB';
  }

  private sendToast(text: string) {
    this.panel.webview.postMessage({ type: 'toast', text });
  }

  private dispose() {
    GalleryPanel.currentPanel = undefined;
    this.panel.dispose();
    while (this.disposables.length) {
      const d = this.disposables.pop();
      if (d) {
        d.dispose();
      }
    }
  }
}
