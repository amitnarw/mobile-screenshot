import * as vscode from "vscode";
import type { DeviceInfo } from "../devices/types";

export interface DeviceNotice {
  label: string;
  detail?: string;
}

export interface DevicesTreeState {
  devices: DeviceInfo[];
  notices: DeviceNotice[];
}

export function transportLabel(device: DeviceInfo): string {
  switch (device.transport) {
    case "usb":
      return "USB";
    case "wifi":
      return "Wi-Fi";
    case "emulator":
      return "Emulator";
    case "simulator":
      return "Simulator";
    case "physical":
      return "USB";
    default:
      return device.platform === "android" ? "Android" : "iOS";
  }
}

export class DeviceTreeItem extends vscode.TreeItem {
  constructor(
    public readonly device: DeviceInfo,
    public readonly kind: "device" | "notice" | "placeholder",
  ) {
    const isUsable = device.state === "device";
    const contextValue =
      kind === "device"
        ? `mobileDevice.${device.platform}.${isUsable ? "available" : "unavailable"}`
        : `mobileDevice.info`;
    super(device.name, vscode.TreeItemCollapsibleState.None);
    this.contextValue = contextValue;
    if (kind === "device") {
      // Short, scannable row: model is the label; the full serial lives in
      // the tooltip instead of overflowing the row.
      this.description = `${transportLabel(device)} · ${device.state}`;
      this.iconPath = new vscode.ThemeIcon("device-mobile");
    } else if (kind === "notice") {
      this.description = undefined;
      this.iconPath = new vscode.ThemeIcon("info");
    } else {
      this.description = undefined;
      this.iconPath = new vscode.ThemeIcon("info");
    }
    const md = new vscode.MarkdownString();
    md.appendMarkdown(`**${device.name}**\n\n`);
    md.appendMarkdown(`- Platform: ${device.platform}\n`);
    md.appendMarkdown(`- Id: \`${device.id}\`\n`);
    md.appendMarkdown(`- State: ${device.state}\n`);
    if (device.model) {
      md.appendMarkdown(`- Model: ${device.model}\n`);
    }
    if (device.detail) {
      md.appendMarkdown(`- Detail: ${device.detail}\n`);
    }
    if (device.transport) {
      md.appendMarkdown(`- Connection: ${transportLabel(device)}\n`);
    }
    this.tooltip = kind === "device" ? md : device.name;
  }
}

export class DevicesTreeProvider implements vscode.TreeDataProvider<DeviceTreeItem> {
  private readonly onDidChangeTreeDataEmitter = new vscode.EventEmitter<
    // biome-ignore lint/suspicious/noConfusingVoidType: VS Code's TreeDataProvider event signature uses void.
    DeviceTreeItem | undefined | void
  >();
  readonly onDidChangeTreeData = this.onDidChangeTreeDataEmitter.event;

  constructor(private readonly getState: () => DevicesTreeState) {}

  refresh(): void {
    this.onDidChangeTreeDataEmitter.fire();
  }

  getTreeItem(element: DeviceTreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: DeviceTreeItem): DeviceTreeItem[] {
    if (element) {
      return [];
    }
    const { devices, notices } = this.getState();
    const items: DeviceTreeItem[] = [];

    for (const notice of notices) {
      const item = new DeviceTreeItem(
        {
          id: "notice",
          name: notice.label,
          platform: "android",
          state: "unavailable",
        },
        "notice",
      );
      if (notice.detail) {
        item.tooltip = notice.detail;
      }
      items.push(item);
    }
    for (const device of devices) {
      items.push(new DeviceTreeItem(device, "device"));
    }
    if (devices.length === 0 && notices.length === 0) {
      items.push(
        new DeviceTreeItem(
          {
            id: "none",
            name: "No devices found — connect a device and Refresh",
            platform: "android",
            state: "unknown",
          },
          "placeholder",
        ),
      );
    }
    return items;
  }

  dispose(): void {
    this.onDidChangeTreeDataEmitter.dispose();
  }
}
