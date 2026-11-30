import { electronApp, is, optimizer } from "@electron-toolkit/utils";
import {
  AppConfig,
  AppTheme,
  CurrentSeatState,
  ExportTicketPayload,
  OrderResponseProps,
  PlanScreeningDetailProps,
  PrintTicketPayload,
  QrState,
  SeatTypeProps
} from "@shared/types";
import {
  app,
  autoUpdater as electronAutoUpdater,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  safeStorage,
  screen,
  shell,
  type MenuItemConstructorOptions
} from "electron";
import fs from "fs";
import path, { join } from "path";
import icon from "../../resources/icon.ico?asset";
import { createPrintService } from "./print.service";
import ElectronStore from "electron-store";
import { getConfig, setConfig } from "./config.service";
import { setupUpdater } from "./updater.service";
import { createScheduleDisplayConfigService } from "./schedule-display-config.service";
import {
  createScheduleDisplayService,
  type ScheduleDisplayService
} from "./schedule-display.service";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Store = (ElectronStore as any).default ?? ElectronStore;

const store = new Store();
let currentTheme: AppTheme = store.get("theme", "light") as AppTheme;
const enablePackagedDevTools = process.env.APP_ENABLE_DEVTOOLS === "true";
const shouldEnableDevTools = is.dev || enablePackagedDevTools;

const gotTheLock = is.dev || app.requestSingleInstanceLock();

let mainWindow: BrowserWindow | null = null;
let customerWindow: BrowserWindow | null = null;
let scheduleDisplayService: ScheduleDisplayService | null = null;
let currentScreeningData: PlanScreeningDetailProps | null = null;
let currentSeatTypes: SeatTypeProps[] = [];
let currentScreeningOrders: OrderResponseProps[] = [];
/** Icon ghế đã bán hiệu lực của suất đang mở, chuyển cho màn hình khách (null ⇒ giao diện mặc định). */
let currentSoldIconUrl: string | null = null;

let currentSeatState: CurrentSeatState = {
  selectedSeats: [],
  cancelMode: false,
  selectedFloor: null
};

let currentQrState: QrState = {
  isOpen: false
};

const printService = createPrintService();
let hasConfirmedAppQuit = false;
let isQuitConfirmationOpen = false;
let isQuittingForUpdate = false;

function setQuittingForUpdate(isInstalling: boolean) {
  isQuittingForUpdate = isInstalling;

  if (isInstalling) {
    hasConfirmedAppQuit = true;
    isQuitConfirmationOpen = false;
    return;
  }

  // Cài cập nhật thất bại: app tiếp tục chạy nên lần thoát sau phải hỏi xác nhận như bình thường.
  hasConfirmedAppQuit = false;
}

async function confirmAppQuit(parentWindow?: BrowserWindow | null) {
  if (hasConfirmedAppQuit || isQuittingForUpdate) {
    return true;
  }

  if (isQuitConfirmationOpen) {
    return false;
  }

  isQuitConfirmationOpen = true;

  const options = {
    type: "warning" as const,
    title: "Xác nhận thoát chương trình",
    message: "Bạn có chắc chắn muốn thoát chương trình?",
    detail: "Các thao tác đang thực hiện có thể chưa được lưu.",
    buttons: ["Thoát chương trình", "Ở lại"],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  };

  try {
    const result =
      parentWindow && !parentWindow.isDestroyed()
        ? await dialog.showMessageBox(parentWindow, options)
        : await dialog.showMessageBox(options);

    return result.response === 0;
  } finally {
    isQuitConfirmationOpen = false;
  }
}

function quitAppAfterConfirmation() {
  hasConfirmedAppQuit = true;

  if (customerWindow && !customerWindow.isDestroyed()) {
    customerWindow.close();
  }

  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.close();
  }

  app.quit();
}

async function requestAppQuit(parentWindow?: BrowserWindow | null) {
  const shouldQuit = await confirmAppQuit(parentWindow ?? mainWindow);

  if (!shouldQuit) {
    return;
  }

  quitAppAfterConfirmation();
}

function configureDebugTools(win: BrowserWindow, openOnStart = false) {
  if (!shouldEnableDevTools) {
    return;
  }

  win.webContents.on("before-input-event", (event, input) => {
    const key = input.key.toLowerCase();
    const toggleWithShortcut =
      input.type === "keyDown" &&
      (key === "f12" || ((input.control || input.meta) && input.shift && key === "i"));

    if (!toggleWithShortcut) {
      return;
    }

    event.preventDefault();

    if (win.webContents.isDevToolsOpened()) {
      win.webContents.closeDevTools();
      return;
    }

    win.webContents.openDevTools({ mode: "detach" });
  });

  if (openOnStart) {
    win.once("ready-to-show", () => {
      if (!win.isDestroyed()) {
        win.webContents.openDevTools({ mode: "detach" });
      }
    });
  }
}

function configureContextMenu(win: BrowserWindow) {
  win.webContents.on("context-menu", (_event, params) => {
    if (win.isDestroyed() || win.webContents.isDestroyed()) {
      return;
    }

    const { editFlags } = params;

    if (params.isEditable) {
      const menu = Menu.buildFromTemplate([
        { role: "cut", enabled: editFlags.canCut },
        { role: "copy", enabled: editFlags.canCopy },
        { role: "paste", enabled: editFlags.canPaste },
        { type: "separator" },
        { role: "selectAll", enabled: editFlags.canSelectAll }
      ]);

      menu.popup({ window: win });
      return;
    }

    if (!params.selectionText.trim()) {
      return;
    }

    const template: MenuItemConstructorOptions[] = [{ role: "copy", enabled: editFlags.canCopy }];

    if (editFlags.canSelectAll) {
      template.push({ type: "separator" }, { role: "selectAll", enabled: true });
    }

    Menu.buildFromTemplate(template).popup({ window: win });
  });
}

function loadRenderer(win: BrowserWindow, route: string) {
  if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
    win.loadURL(`${process.env["ELECTRON_RENDERER_URL"]}#${route}`);
  } else {
    win.loadFile(join(__dirname, "../renderer/index.html"), { hash: route });
  }
}

const getTemplatePath = () => {
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, "resources", "ticket-template.html"),
        path.join(process.resourcesPath, "ticket-template.html"),
        path.join(app.getAppPath(), "resources", "ticket-template.html"),
        path.join(process.resourcesPath, "app.asar.unpacked", "resources", "ticket-template.html")
      ]
    : [path.join(__dirname, "../../resources/ticket-template.html")];

  const templatePath = candidates.find((candidate) => fs.existsSync(candidate));

  if (!templatePath) {
    throw new Error(
      `Không tìm thấy file ticket-template.html. Candidates: ${candidates.join(", ")}`
    );
  }

  return templatePath;
};

function normalizeTemplateValue(value: unknown) {
  if (value == null) {
    return "";
  }

  const normalizedValue = String(value);
  const comparableValue = normalizedValue.trim().toLowerCase();

  return comparableValue === "null" || comparableValue === "undefined" ? "" : normalizedValue;
}

function renderTemplate(html: string, data: Record<string, unknown>) {
  let result = html;
  Object.entries(data).forEach(([key, value]) => {
    result = result.replaceAll(`{{${key}}}`, normalizeTemplateValue(value));
  });
  return result;
}

function getExportTicketLogPath() {
  return path.join(app.getPath("userData"), "logs", "export-ticket.log");
}

function writeExportTicketLog(message: string, meta?: unknown) {
  try {
    const logPath = getExportTicketLogPath();
    fs.mkdirSync(path.dirname(logPath), { recursive: true });

    const timestamp = new Date().toISOString();
    const metaText =
      meta === undefined
        ? ""
        : ` ${typeof meta === "string" ? meta : JSON.stringify(meta, null, 2)}`;

    fs.appendFileSync(logPath, `[${timestamp}] ${message}${metaText}\n`, "utf-8");
  } catch (logError) {
    console.error("[export-ticket][log-write-failed]", logError);
  }
}

async function renderTicketImage(htmlContent, outputPath) {
  const win = new BrowserWindow({
    width: 800,
    height: 600,
    show: false,
    useContentSize: true,
    webPreferences: {
      offscreen: true
    }
  });

  await win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(htmlContent));

  // đợi font + image load
  await new Promise((res) => setTimeout(res, 1500));

  // Lấy kích thước thực
  const actualSize = await win.webContents.executeJavaScript(`
    (() => {
      // Tính toán kích thước thực của content
      const body = document.body;
      const html = document.documentElement;
      
      const width = Math.max(
        body.scrollWidth,
        body.offsetWidth,
        html.clientWidth,
        html.scrollWidth,
        html.offsetWidth
      );
      
      const height = Math.max(
        body.scrollHeight,
        body.offsetHeight,
        html.clientHeight,
        html.scrollHeight,
        html.offsetHeight
      );
      
      return { 
        width: Math.ceil(width), 
        height: Math.ceil(height),
        devicePixelRatio: window.devicePixelRatio || 1
      };
    })();
  `);

  // Resize window
  win.setContentSize(actualSize.width, actualSize.height);

  // Đợi resize
  await new Promise((res) => setTimeout(res, 300));

  // Capture với kích thước thực
  const image = await win.webContents.capturePage({
    x: 0,
    y: 0,
    width: actualSize.width,
    height: actualSize.height
  });

  fs.writeFileSync(outputPath, image.toPNG());

  win.destroy();
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1024,
    height: 768,
    show: false,
    autoHideMenuBar: true,
    icon,
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      sandbox: false,
      devTools: shouldEnableDevTools
    },
    kiosk: true
  });

  configureDebugTools(mainWindow, enablePackagedDevTools);
  configureContextMenu(mainWindow);

  mainWindow.on("ready-to-show", () => {
    mainWindow?.show();
  });

  mainWindow.on("close", (event) => {
    if (hasConfirmedAppQuit || isQuittingForUpdate) {
      return;
    }

    event.preventDefault();
    void requestAppQuit(mainWindow);
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url);
    return { action: "deny" };
  });

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
    mainWindow.loadURL(process.env["ELECTRON_RENDERER_URL"]);
  } else {
    mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
  }

  setupUpdater(mainWindow, {
    onInstallUpdateStateChange: setQuittingForUpdate
  });
}

function getExternalDisplay() {
  const displays = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();

  const external = displays.find((d) => d.id !== primary.id);

  if (!external) {
    return null;
  }

  return external;
}

function createCustomerWindow(route: string) {
  const externalDisplay = getExternalDisplay();

  if (!externalDisplay) {
    return;
  }

  if (customerWindow && !customerWindow.isDestroyed()) {
    loadRenderer(customerWindow, route);
    customerWindow.focus();
    return;
  }

  const window = new BrowserWindow({
    x: externalDisplay.bounds.x,
    y: externalDisplay.bounds.y,
    width: externalDisplay.bounds.width,
    height: externalDisplay.bounds.height,
    kiosk: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      sandbox: false,
      devTools: shouldEnableDevTools
    }
  });

  customerWindow = window;

  configureDebugTools(window);
  configureContextMenu(window);

  loadRenderer(window, route);

  // Rời suất rồi vào lại nhanh: `closed` của cửa sổ cũ có thể đến sau khi cửa sổ mới đã được tạo. Chỉ xóa tham
  // chiếu khi đúng cửa sổ này còn là cửa sổ hiện tại, nếu không main mất cửa sổ mới và ngừng chuyển dữ liệu
  // (suất, đơn, icon ghế, ghế đang chọn, QR) sang màn hình khách.
  window.on("closed", () => {
    if (customerWindow === window) customerWindow = null;
  });
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      mainWindow.show();
    }
  });

  app.whenReady().then(() => {
    // Set app user model id for windows
    electronApp.setAppUserModelId("com.electron");

    // Default open or close DevTools by F12 in development
    // and ignore CommandOrControl + R in production.
    // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
    app.on("browser-window-created", (_, window) => {
      optimizer.watchWindowShortcuts(window);
    });

    ipcMain.handle("get-config", () => {
      return getConfig();
    });

    ipcMain.handle("set-config", (_, config: AppConfig) => {
      setConfig(config);
    });

    const displayConfigService = createScheduleDisplayConfigService({
      configPath: path.join(app.getPath("userData"), "schedule-display.json"),
      encryption: safeStorage
    });
    const displayService = createScheduleDisplayService({
      rendererRoot: join(__dirname, "../schedule"),
      getSecret: () => displayConfigService.getApiKey()
    });
    scheduleDisplayService = displayService;

    ipcMain.handle("schedule-display:get-status", () => displayService.getStatus());
    ipcMain.handle("schedule-display:set-api-key", async (_, apiKey: string) => {
      if (typeof apiKey !== "string") throw new Error("Khóa API không hợp lệ");
      displayConfigService.setApiKey(apiKey);
      return displayService.getStatus();
    });
    ipcMain.handle("schedule-display:test-connection", (_, apiKey?: string) =>
      displayService.testConnection(typeof apiKey === "string" ? apiKey : undefined)
    );

    void displayService.start();

    ipcMain.handle("get-printers", async (event) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (!win) return [];

      const printers = await win.webContents.getPrintersAsync();
      return printers;
    });

    ipcMain.handle("customer:open", async (_, id: number) => {
      createCustomerWindow(`/plan-screening/${id}?view=customer`);
    });

    ipcMain.handle("customer:open-route", async (_, route: string) => {
      createCustomerWindow(route);
    });

    ipcMain.handle("customer:close", async () => {
      if (!customerWindow || customerWindow.isDestroyed()) {
        return { success: false };
      }

      customerWindow.close();
      customerWindow = null;

      return { success: true };
    });

    ipcMain.on("customer:request-init", (event) => {
      event.sender.send("customer:update-data", {
        data: currentScreeningData,
        seatTypes: currentSeatTypes,
        orders: currentScreeningOrders,
        soldIconUrl: currentSoldIconUrl
      });
      event.sender.send("customer:seat-sync", currentSeatState);
    });

    ipcMain.on(
      "customer:update-data",
      (
        _,
        payload: {
          data: PlanScreeningDetailProps | null;
          seatTypes: SeatTypeProps[];
          orders: OrderResponseProps[];
          soldIconUrl?: string | null;
        }
      ) => {
        currentScreeningData = payload?.data ?? null;
        currentSeatTypes = payload?.seatTypes ?? [];
        currentScreeningOrders = payload?.orders ?? [];
        currentSoldIconUrl = payload?.soldIconUrl ?? null;

        if (customerWindow && !customerWindow.isDestroyed()) {
          customerWindow.webContents.send("customer:update-data", payload);
        }
      }
    );

    ipcMain.on("booking:seat-update", (_, payload) => {
      // update state trung tâm
      currentSeatState = payload;

      // broadcast sang customer
      if (customerWindow && !customerWindow.isDestroyed()) {
        customerWindow.webContents.send("customer:seat-sync", currentSeatState);
      }
    });

    ipcMain.on("qr:open", (_, data) => {
      currentQrState = {
        isOpen: true,
        data
      };

      customerWindow?.webContents.send("qr:sync", currentQrState);
    });

    ipcMain.on("qr:close", () => {
      currentQrState = { isOpen: false };

      customerWindow?.webContents.send("qr:sync", currentQrState);
    });

    ipcMain.handle(
      "print-tickets",
      async (_, tickets: PrintTicketPayload[], printerName?: string) => {
        if (!tickets || tickets.length === 0) {
          throw new Error("No tickets to print");
        }

        if (!printerName) {
          throw new Error("No printer selected");
        }

        return printService.enqueue(async () => {
          for (const ticket of tickets) {
            await printService.printSingleTicket(ticket, printerName);
          }
        });
      }
    );

    ipcMain.on("theme:update", (_, theme: AppTheme) => {
      currentTheme = theme;
      store.set("theme", theme);

      mainWindow?.webContents.send("theme:update", theme);
      customerWindow?.webContents.send("theme:update", theme);
    });

    ipcMain.on("theme:request", (event) => {
      event.sender.send("theme:update", currentTheme);
    });

    function getDefaultExportDir() {
      if (!app.isPackaged) {
        return path.join(process.cwd(), "dev-data", "temp");
      }

      return path.join(app.getPath("downloads"), "ncc-system", "temp");
    }

    ipcMain.handle("get-default-export-folder", () => {
      const tempDir = getDefaultExportDir();

      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }

      return tempDir;
    });

    ipcMain.handle("select-folder", async () => {
      const result = await dialog.showOpenDialog({
        properties: ["openDirectory"]
      });

      if (result.canceled) return null;

      return result.filePaths[0];
    });

    ipcMain.handle("read-file", async (_, filePath) => {
      const data = await fs.promises.readFile(filePath);
      return new Uint8Array(data.buffer);
    });

    ipcMain.handle("save-file", async (event, payload) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      const dialogOptions = {
        defaultPath: payload.defaultFileName,
        filters: payload.filters
      };
      const result = win
        ? await dialog.showSaveDialog(win, dialogOptions)
        : await dialog.showSaveDialog(dialogOptions);

      if (result.canceled || !result.filePath) {
        return { canceled: true };
      }

      try {
        await fs.promises.writeFile(result.filePath, Buffer.from(payload.content));

        if (payload.openAfterSave) {
          const openError = await shell.openPath(result.filePath);

          if (openError) {
            throw new Error(`Đã lưu file nhưng không thể mở tự động: ${openError}`);
          }
        }
      } catch (error) {
        if (error && typeof error === "object" && "code" in error) {
          const errorCode = String(error.code);

          if (errorCode === "EBUSY" || errorCode === "EPERM" || errorCode === "EACCES") {
            throw new Error(
              "Không thể lưu file vì file đang được mở hoặc bị khóa bởi ứng dụng khác. Vui lòng đóng file rồi thử lại."
            );
          }
        }

        throw error;
      }

      return {
        canceled: false,
        filePath: result.filePath
      };
    });

    ipcMain.handle("export-ticket", async (_, payload: ExportTicketPayload) => {
      try {
        const templatePath = getTemplatePath();
        writeExportTicketLog("templatePath", templatePath);
        writeExportTicketLog("payload", {
          barCode: payload.barCode,
          folder: payload.folder,
          imageSource: payload.imageSource,
          filmName: payload.filmName,
          openAfterExport: payload.openAfterExport !== false
        });

        const htmlTemplate = fs.readFileSync(templatePath, "utf-8");
        const fontPath = path.join(path.dirname(templatePath), "UTM Bebas.ttf");

        if (!fs.existsSync(fontPath)) {
          throw new Error(`Không tìm thấy file font UTM Bebas.ttf: ${fontPath}`);
        }

        const fontSource = `data:font/ttf;base64,${fs.readFileSync(fontPath).toString("base64")}`;

        const html = renderTemplate(htmlTemplate, {
          fontSource,
          filmName: payload.filmName,
          filmNameEn: payload.filmNameEn,
          countryName: payload.countryName,
          duration: payload.duration,
          date: payload.date,
          datetime: payload.datetime,
          room: payload.room,
          seat: payload.seat,
          imageSource: payload.imageSource,
          qrImage: payload.qrImage,
          barCode: payload.barCode,
          categories: payload.categories,
          floor: payload.floor
        });

        const outputPath = path.join(payload.folder, `${payload.barCode}.png`);
        writeExportTicketLog("outputPath", outputPath);

        fs.mkdirSync(payload.folder, { recursive: true });

        await renderTicketImage(html, outputPath);

        if (payload.openAfterExport !== false) {
          const openError = await shell.openPath(outputPath);

          if (openError) {
            throw new Error(`Đã xuất vé nhưng không thể mở ảnh tự động: ${openError}`);
          }
        }

        writeExportTicketLog("success", outputPath);
        return outputPath;
      } catch (error) {
        console.error("[export-ticket] failed:", error);
        writeExportTicketLog("failed", {
          message: error instanceof Error ? error.message : "Unknown export-ticket error",
          stack: error instanceof Error ? error.stack : undefined
        });
        const message = error instanceof Error ? error.message : "Unknown export-ticket error";
        throw new Error(`Xuất vé thất bại: ${message}`);
      }
    });

    ipcMain.on("app:quit", () => {
      void requestAppQuit(mainWindow);
    });

    ipcMain.on("app:quit-confirmed", () => {
      quitAppAfterConfirmation();
    });

    createWindow();

    app.on("activate", function () {
      // On macOS it's common to re-create a window in the app when the
      // dock icon is clicked and there are no other windows open.
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on("window-all-closed", () => {
  if (isQuittingForUpdate) {
    return;
  }

  if (process.platform !== "darwin") {
    void requestAppQuit(mainWindow);
  }
});

app.on("before-quit", (event) => {
  if (hasConfirmedAppQuit || isQuittingForUpdate) {
    return;
  }

  event.preventDefault();
  void requestAppQuit(mainWindow);
});

app.on("will-quit", () => {
  void scheduleDisplayService?.stop();
});

electronAutoUpdater.on("before-quit-for-update", () => {
  setQuittingForUpdate(true);
});

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
