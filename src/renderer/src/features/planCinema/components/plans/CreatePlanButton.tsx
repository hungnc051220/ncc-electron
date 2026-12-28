import { PlusOutlined } from "@ant-design/icons";
import { useCreatePlanCinema } from "@renderer/hooks/planCinemas/useCreatePlanCinema";
import { usePlanCinemas } from "@renderer/hooks/planCinemas/usePlanCinemas";
import { useCreatePlanFilm } from "@renderer/hooks/planFilms/useCreatePlanFilm";
import { fetchPlanFilmList } from "@renderer/hooks/planFilms/usePlanFilmList";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { usePermission } from "@renderer/permissions/usePermission";
import type { PlanCinemaProps } from "@shared/types";
import { Button, Form, Input, Modal, Select } from "antd";
import { useState } from "react";
import { searchOption } from "../../lib/schedule";

type FieldType = { name: string; desciption?: string; copyFrom?: number };

const CreatePlanModal = ({
  onClose,
  onCreated
}: {
  onClose: () => void;
  onCreated: (planId: number) => void;
}) => {
  const { message } = useAntdApp();
  const [form] = Form.useForm<FieldType>();
  const [saving, setSaving] = useState(false);
  const createPlan = useCreatePlanCinema();
  const createPlanFilm = useCreatePlanFilm();
  const updating = usePlanCinemas({ current: 1, pageSize: 20, statusGroup: "updating" });
  const approved = usePlanCinemas({ current: 1, pageSize: 20, statusGroup: "approved" });
  const sources = [...(updating.data?.data ?? []), ...(approved.data?.data ?? [])];

  const copyFilms = async (planId: number, sourceId: number) => {
    const films = await fetchPlanFilmList(sourceId);
    if (films.length === 0) return;
    await createPlanFilm.mutateAsync(
      films.map((film, order) => ({ planCinemaId: planId, filmId: film.filmId, order }))
    );
  };

  const onFinish = async ({ name, desciption, copyFrom }: FieldType) => {
    setSaving(true);
    let plan: PlanCinemaProps;
    try {
      plan = await createPlan.mutateAsync({ name, desciption: desciption ?? "" });
    } catch (error) {
      message.error(getApiErrorMessage(error, "Tạo kế hoạch chiếu phim thất bại"));
      setSaving(false);
      return;
    }
    // Kế hoạch đã tạo xong: chép phim lỗi vẫn mở kế hoạch, để người dùng không tạo trùng khi thử lại.
    try {
      if (copyFrom) await copyFilms(plan.id, copyFrom);
      message.success("Tạo kế hoạch chiếu phim thành công");
    } catch (error) {
      message.warning(
        `Đã tạo kế hoạch nhưng chưa chép được danh sách phim: ${getApiErrorMessage(error, "vui lòng thêm phim thủ công")}`
      );
    }
    onCreated(plan.id);
    onClose();
  };

  return (
    <Modal
      open
      title="Tạo kế hoạch chiếu phim"
      okText="Tạo và mở kế hoạch"
      onCancel={onClose}
      onOk={() => form.submit()}
      confirmLoading={saving}
      cancelButtonProps={{ disabled: saving }}
      width={560}
    >
      <Form<FieldType> form={form} layout="vertical" onFinish={onFinish}>
        <Form.Item<FieldType>
          name="name"
          label="Tên kế hoạch"
          rules={[{ required: true, whitespace: true, message: "Nhập tên kế hoạch" }]}
        >
          <Input autoFocus placeholder="Nhập tên kế hoạch" />
        </Form.Item>
        <Form.Item<FieldType> name="desciption" label="Mô tả">
          <Input.TextArea rows={2} placeholder="Nhập mô tả kế hoạch" />
        </Form.Item>
        <Form.Item<FieldType> name="copyFrom" label="Chép danh sách phim từ (không bắt buộc)">
          <Select
            allowClear
            placeholder="Bắt đầu với danh sách phim trống"
            options={sources.map((plan) => ({ value: plan.id, label: plan.name }))}
            showSearch={searchOption}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
};

/** Tạo kế hoạch; có thể chép luôn danh sách phim từ kế hoạch gần đây. Tạo xong mở ngay kế hoạch mới. */
const CreatePlanButton = ({
  type = "default",
  onCreated
}: {
  type?: "primary" | "default";
  onCreated: (planId: number) => void;
}) => {
  const { can } = usePermission();
  const [open, setOpen] = useState(false);
  if (!can("plan_cinema", "create")) return null;
  return (
    <>
      <Button type={type} icon={<PlusOutlined />} onClick={() => setOpen(true)}>
        Thêm kế hoạch
      </Button>
      {open && <CreatePlanModal onClose={() => setOpen(false)} onCreated={onCreated} />}
    </>
  );
};

export default CreatePlanButton;
