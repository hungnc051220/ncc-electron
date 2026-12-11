import { usersApi } from "@renderer/api/users.api";
import type { UserProps } from "@shared/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ChangeHiddenUserDialog from "./ChangeHiddenUserDialog";

vi.mock("@renderer/api/users.api", () => ({ usersApi: { update: vi.fn() } }));

// Dòng danh sách khi đang lọc theo nhóm 3: `roleIds` chỉ còn nhóm đang lọc, người dùng thật có nhóm 1 và 3.
const inputFilteredRow: UserProps = {
  id: 42,
  username: "thungan01",
  email: "thungan01@example.com",
  manufacturerId: 0,
  customerFirstName: "Nguyễn",
  customerLastName: "An",
  address: "",
  mobile: "0900000000",
  roleIds: "3",
  isHidden: false,
  fullname: "Nguyễn An"
};

const renderDialog = () => {
  const onOpenChange = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <ChangeHiddenUserDialog
            open
            onOpenChange={onOpenChange}
            user={inputFilteredRow}
            username={inputFilteredRow.username}
          />
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
  return { onOpenChange };
};

describe("ChangeHiddenUserDialog", () => {
  beforeEach(() => {
    vi.mocked(usersApi.update).mockReset();
  });

  it("chỉ gửi isHidden, không gửi roleIds của dòng danh sách đã lọc", async () => {
    vi.mocked(usersApi.update).mockResolvedValue({});
    const { onOpenChange } = renderDialog();

    fireEvent.click(screen.getByRole("button", { name: /OK/ }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(usersApi.update).toHaveBeenCalledTimes(1);
    expect(usersApi.update).toHaveBeenCalledWith(42, { isHidden: true });
  });
});
