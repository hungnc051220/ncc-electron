import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import InvoiceCustomerView from "./InvoiceCustomerView";

describe("InvoiceCustomerView", () => {
  it("lists a company's details for the customer to check", () => {
    render(
      <InvoiceCustomerView
        data={{
          kind: "invoice",
          invoiceType: "business",
          partyA: "Công ty ABC",
          taxCode: "0107003437",
          address: "123 Nguyễn Huệ",
          email: "ketoan@abc.vn"
        }}
      />
    );

    expect(screen.getByText("Quý khách vui lòng kiểm tra thông tin hóa đơn")).toBeInTheDocument();
    expect(screen.getByText("Đơn vị / công ty", { exact: false })).toBeInTheDocument();
    for (const value of ["Công ty ABC", "0107003437", "123 Nguyễn Huệ", "ketoan@abc.vn"]) {
      expect(screen.getByText(value)).toBeInTheDocument();
    }
    expect(screen.getByText("Người mua hàng / đại diện")).toBeInTheDocument();
  });

  it("shows an individual's fields and marks the empty ones", () => {
    render(
      <InvoiceCustomerView
        data={{ kind: "invoice", invoiceType: "personal", partyA: "Nguyễn Văn A" }}
      />
    );

    expect(screen.getByText("Họ tên người mua")).toBeInTheDocument();
    expect(screen.queryByText("Địa chỉ")).toBeNull();
    expect(screen.queryByText("Tên đơn vị")).toBeNull();
    expect(screen.getAllByText("—")).toHaveLength(4);
  });
});
