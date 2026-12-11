import { useEffect, useId, useRef, useState } from "react";
import { ModalFocusScopeContext } from "./modalFocusScopeContext";
import type {
  FormEvent,
  ReactNode,
} from "react";
import { Eye, EyeOff, Loader2, X } from "lucide-react";
import type {
  ChangePasswordPayload,
  ProvisionOwnerPayload,
} from "./userManagement.types";

import { ProvisionFacilityLookup } from './ProvisionFacilityLookup';
import type { FacilityListItem } from '../facilities/facilities.types';

interface ModalShellProps {
  title: string;
  description: string;
  onClose: () => void;
  canClose?: boolean;
  returnFocus?: HTMLElement | null;
  children: ReactNode;
}

/**Khung giao diện cho các modal trong hệ thống quản trị người dùng. */
export function ModalShell({
  title,
  description,
  onClose,
  canClose = true,
  returnFocus,
  children,
}: ModalShellProps) {
  const titleId = useId();
  const descriptionId = useId();
  const modalFocusScopeId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const canCloseRef = useRef(canClose);

  // Giữ callback mới nhất mà không phải đăng ký lại listener toàn cục mỗi lần render.
  onCloseRef.current = onClose;
  canCloseRef.current = canClose;

  useEffect(() => {
    previousFocusRef.current = returnFocus ?? (
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    );

    const dialog = dialogRef.current;
    if (!dialog) return;

    const body = document.body;
    const documentElement = document.documentElement;
    const scrollY = window.scrollY;
    const previousBodyStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
      paddingRight: body.style.paddingRight,
    };
    const previousDocumentOverflow = documentElement.style.overflow;
    const scrollbarWidth = window.innerWidth - documentElement.clientWidth;
    const currentPaddingRight =
      Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;

    documentElement.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${currentPaddingRight + scrollbarWidth}px`;
    }

    const focusableSelector =
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
    const portalRoots = () =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          `[data-modal-portal="${modalFocusScopeId}"]`,
        ),
      );
    const focusableElements = () => {
      const dialogFocusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          focusableSelector,
        ),
      );
      const portalFocusable = portalRoots().flatMap((root) =>
        Array.from(root.querySelectorAll<HTMLElement>(focusableSelector)),
      );
      const comboboxIndex = dialogFocusable.findIndex(
        (element) => element.getAttribute("role") === "combobox",
      );
      if (comboboxIndex < 0) return [...dialogFocusable, ...portalFocusable];
      return [
        ...dialogFocusable.slice(0, comboboxIndex + 1),
        ...portalFocusable,
        ...dialogFocusable.slice(comboboxIndex + 1),
      ];
    };

    const firstFocusable = focusableElements()[0];
    (firstFocusable ?? dialog).focus();

    // Khóa vòng Tab trong modal và ngăn Escape đóng modal bắt buộc.
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && canCloseRef.current) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") return;
      const currentFocusable = focusableElements();
      if (currentFocusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = currentFocusable[0];
      const last = currentFocusable[currentFocusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        (dialog.contains(target) || portalRoots().some((root) => root.contains(target)))
      ) return;
      // Đưa focus quay lại modal nếu trình duyệt hoặc công cụ hỗ trợ đẩy focus ra ngoài.
      const firstAvailable = focusableElements()[0];
      (firstAvailable ?? dialog).focus();
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", handleFocusIn);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", handleFocusIn);
      documentElement.style.overflow = previousDocumentOverflow;
      body.style.position = previousBodyStyles.position;
      body.style.top = previousBodyStyles.top;
      body.style.left = previousBodyStyles.left;
      body.style.right = previousBodyStyles.right;
      body.style.width = previousBodyStyles.width;
      body.style.overflow = previousBodyStyles.overflow;
      body.style.paddingRight = previousBodyStyles.paddingRight;
      previousFocusRef.current?.focus();
      if (window.scrollY !== scrollY) window.scrollTo(0, scrollY);
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
      role="presentation"
    >
      <ModalFocusScopeContext.Provider value={modalFocusScopeId}>
        <div
          ref={dialogRef}
          data-modal-focus-scope={modalFocusScopeId}
          className="max-h-[calc(100vh-2rem)] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
          tabIndex={-1}
        >
          <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
            <div>
              <h2 id={titleId} className="text-lg font-bold leading-7 text-slate-950">
                {title}
              </h2>
              <p id={descriptionId} className="body-copy mt-1 text-slate-500">{description}</p>
            </div>
            {canClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-4 focus:ring-blue-100"
                aria-label="Đóng cửa sổ"
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            )}
          </div>
          {children}
        </div>
      </ModalFocusScopeContext.Provider>
    </div>
  );
}

interface ProvisionOwnerFormState {
  email: string;
  fullName: string;
  phoneNumber: string;
}

interface ProvisionOwnerModalProps {
  isSubmitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (payload: ProvisionOwnerPayload) => Promise<void>;
}

export interface FacilityOption {
  id: string;
  name: string;
  address?: string | null;
  code?: string | null;
}

/**
 * Modal cấp tài khoản OWNER cho chủ cơ sở PCCC.
 * Thu thập thông tin người dùng và mã cơ sở được liên kết.
 */
export function ProvisionOwnerModal({
  isSubmitting,
  error,
  onClose,
  onSubmit,
}: ProvisionOwnerModalProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState<ProvisionOwnerFormState>({
    email: "",
    fullName: "",
    phoneNumber: "",
  });
  const [touched, setTouched] = useState({
    fullName: false,
    email: false,
    phoneNumber: false,
  });
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [selectedFacility, setSelectedFacility] = useState<FacilityListItem | null>(null);
  const update = (field: keyof ProvisionOwnerFormState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };
  const facilitySelectionReady = selectedFacility?.ownerUserId === null && selectedFacility.status === 'ACTIVE';

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    setSubmitAttempted(true);
    setTouched({ fullName: true, email: true, phoneNumber: true });
    if (provisionInvalid) {
      window.requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    const payload: ProvisionOwnerPayload = {
      email: form.email.trim(),
      fullName: form.fullName.trim(),
      ...(normalizedPhone ? { phone: normalizedPhone } : {}),
      facilityId: selectedFacility?.id ?? "",
    };

    await onSubmit(payload);
  };

  const markTouched = (field: keyof typeof touched) => {
    setTouched((current) => ({ ...current, [field]: true }));
  };

  const showFieldError = (field: keyof typeof touched) =>
    touched[field] || submitAttempted;
  const fullNameInvalid =
    form.fullName.trim().length === 0 ||
    !/[\p{L}]/u.test(form.fullName);
  const emailInvalid =
    form.email.trim().length > 0 &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim());
  const normalizedPhone = form.phoneNumber.replace(/[\s()-]/g, "");
  // Chỉ chấp nhận số di động Việt Nam 10 chữ số với đầu số hợp lệ.
  const phoneInvalid =
    form.phoneNumber.trim().length > 0 &&
    !/^(03|05|07|08|09)\d{8}$/.test(normalizedPhone);
  const provisionInvalid =
    fullNameInvalid ||
    form.email.trim().length === 0 ||
    emailInvalid ||
    phoneInvalid ||
    !facilitySelectionReady;
  return (
    <ModalShell
      title="Cấp tài khoản chủ cơ sở"
      description="Tài khoản chỉ được tạo bởi cán bộ có thẩm quyền."
      onClose={onClose}
      canClose={!isSubmitting}
    >
      <form
        ref={formRef}
        noValidate
        onSubmit={handleSubmit}
        className="users-provision-form"
      >
        <div className="users-provision-body">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="form-label block space-y-2">
              Họ và tên <span className="text-red-700" aria-hidden="true">*</span>
              <input
                id="owner-full-name"
                required
                value={form.fullName}
                onChange={(event) => update("fullName", event.target.value)}
                onBlur={() => markTouched("fullName")}
                placeholder="Nguyễn Văn An"
                aria-invalid={showFieldError("fullName") && fullNameInvalid}
                aria-describedby={
                  showFieldError("fullName") && fullNameInvalid
                    ? "owner-full-name-error"
                    : undefined
                }
                className="field-control"
              />
              {showFieldError("fullName") && fullNameInvalid && (
                <span id="owner-full-name-error" role="alert" className="caption-copy block font-medium text-red-600">
                  {form.fullName.trim().length === 0
                    ? "Vui lòng nhập họ và tên."
                    : "Vui lòng nhập họ và tên có ít nhất một chữ cái."}
                </span>
              )}
            </label>
            <label className="form-label block space-y-2">
              Email đăng nhập <span className="text-red-700" aria-hidden="true">*</span>
              <input
                id="owner-email"
                required
                type="email"
                value={form.email}
                onChange={(event) => update("email", event.target.value)}
                onBlur={() => markTouched("email")}
                placeholder="chucoso@doanhnghiep.vn"
                aria-invalid={
                  showFieldError("email") &&
                  (form.email.trim().length === 0 || emailInvalid)
                }
                aria-describedby={
                  showFieldError("email") &&
                  (form.email.trim().length === 0 || emailInvalid)
                    ? "owner-email-error"
                    : undefined
                }
                className="field-control"
              />
              {showFieldError("email") &&
                (form.email.trim().length === 0 || emailInvalid) && (
                  <span id="owner-email-error" role="alert" className="caption-copy block font-medium text-red-600">
                    {form.email.trim().length === 0
                      ? "Vui lòng nhập email."
                      : "Vui lòng nhập email hợp lệ."}
                  </span>
                )}
            </label>
            <label className="users-provision-phone form-label block">
              <span className="block">Số điện thoại (không bắt buộc)</span>
              <input
                id="owner-phone"
                inputMode="tel"
                value={form.phoneNumber}
                onChange={(event) => update("phoneNumber", event.target.value)}
                onBlur={() => markTouched("phoneNumber")}
                placeholder="090 000 0000"
                aria-invalid={
                  showFieldError("phoneNumber") && phoneInvalid
                }
                aria-describedby={
                  showFieldError("phoneNumber") && phoneInvalid
                    ? "owner-phone-error"
                    : undefined
                }
                className="field-control mt-2"
              />
              {showFieldError("phoneNumber") && phoneInvalid && (
                  <span id="owner-phone-error" role="alert" className="caption-copy mt-2 block font-medium text-red-600">
                    Số điện thoại phải có 10 chữ số và bắt đầu bằng 03, 05, 07, 08 hoặc 09.
                  </span>
                )}
            </label>
            <ProvisionFacilityLookup selected={selectedFacility} onSelect={setSelectedFacility} disabled={isSubmitting}
              required invalid={submitAttempted && !facilitySelectionReady} />
          </div>

          <div className="users-provision-guidance body-copy rounded-xl bg-blue-50 px-4 py-3 text-blue-800">
            Mật khẩu được tạo tự động và phải đổi khi đăng nhập lần đầu.
          </div>

          {error && (
            <p role="alert" className="body-copy rounded-lg bg-red-50 px-4 py-3 text-red-700">
              {error}
            </p>
          )}
        </div>
        <div className="users-provision-footer flex justify-end gap-3 border-t border-slate-100 pt-5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="button-secondary"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="button-primary"
          >
            {isSubmitting && <Loader2 size={16} className="animate-spin" />}
            {isSubmitting ? "Đang cấp tài khoản..." : "Cấp tài khoản"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

interface ChangePasswordModalProps {
  isSubmitting: boolean;
  error: string | null;
  isMandatory?: boolean;
  onLogout?: () => void;
  onClose: () => void;
  onSubmit: (payload: ChangePasswordPayload) => Promise<void>;
}

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  visible: boolean;
  autoComplete: "current-password" | "new-password";
  onChange: (value: string) => void;
  onToggleVisibility: () => void;
  onBlur?: () => void;
  minLength?: number;
  error?: string;
}

/** Trường nhập mật khẩu dùng chung, hỗ trợ ẩn/hiện nội dung. */
function PasswordField({
  id,
  label,
  value,
  visible,
  autoComplete,
  onChange,
  onToggleVisibility,
  onBlur,
  minLength,
  error,
}: PasswordFieldProps) {
  return (
    <div className="form-label block space-y-2">
      <label htmlFor={id}>{label}</label>
      <span className="relative block">
        <input
          id={id}
          required
          minLength={minLength}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className="field-control pr-11"
        />
        <button
          type="button"
          onClick={onToggleVisibility}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-4 focus:ring-blue-100"
          aria-label={
            visible
              ? `Ẩn ${label.toLowerCase()}`
              : `Hiện ${label.toLowerCase()}`
          }
          aria-pressed={visible}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </span>
      {error && (
        <span id={`${id}-error`} role="alert" className="caption-copy block font-medium text-red-600">
          {error}
        </span>
      )}
    </div>
  );
}

/**
 * Modal thay đổi mật khẩu cá nhân, yêu cầu nhập mật khẩu hiện tại và mật khẩu mới.
 * Mật khẩu mới phải dài tối thiểu 8 ký tự và không được trùng với mật khẩu cũ.
 */
export function ChangePasswordModal({
  isSubmitting,
  error,
  isMandatory = false,
  onLogout,
  onClose,
  onSubmit,
}: ChangePasswordModalProps) {
  const [form, setForm] = useState<ChangePasswordPayload>({
    oldPassword: "",
    newPassword: "",
  });
  const [confirmPassword, setConfirmPassword] = useState("");
  const [visibleFields, setVisibleFields] = useState({
    currentPassword: false,
    newPassword: false,
    confirmPassword: false,
  });
  const [touched, setTouched] = useState({
    currentPassword: false,
    newPassword: false,
    confirmPassword: false,
  });
  const currentPasswordEmpty = form.oldPassword.length === 0;
  const newPasswordEmpty = form.newPassword.length === 0;
  const confirmPasswordEmpty = confirmPassword.length === 0;
  const reusesCurrentPassword =
    form.oldPassword.length > 0 &&
    form.oldPassword === form.newPassword;
  const newPasswordTooShort =
    form.newPassword.length > 0 && form.newPassword.length < 8;
  const newPasswordHasUppercase = /[A-Z]/.test(form.newPassword);
  const newPasswordHasNumber = /\d/.test(form.newPassword);
  const newPasswordHasSpecialCharacter = /[\p{P}\p{S}]/u.test(
    form.newPassword,
  );
  const confirmPasswordTooShort =
    confirmPassword.length > 0 && confirmPassword.length < 8;
  const passwordsDoNotMatch =
    confirmPassword.length > 0 && form.newPassword !== confirmPassword;
  const isFormInvalid =
    currentPasswordEmpty ||
    newPasswordEmpty ||
    confirmPasswordEmpty ||
    newPasswordTooShort ||
    !newPasswordHasUppercase ||
    !newPasswordHasNumber ||
    !newPasswordHasSpecialCharacter ||
    confirmPasswordTooShort ||
    reusesCurrentPassword ||
    passwordsDoNotMatch;

  // Kiểm tra lại trước khi gọi API để không phụ thuộc riêng vào trạng thái nút.
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isFormInvalid || isSubmitting) return;
    await onSubmit(form);
  };

  const markTouched = (field: keyof typeof touched) => {
    setTouched((current) => ({ ...current, [field]: true }));
  };

  return (
    <ModalShell
      title="Đổi mật khẩu"
      description="Mật khẩu mới cần tối thiểu 8 ký tự, gồm chữ hoa, chữ số và ký tự đặc biệt."
      onClose={onClose}
      canClose={!isMandatory && !isSubmitting}
    >
      <form
        noValidate
        onSubmit={handleSubmit}
        aria-busy={isSubmitting}
        className="space-y-5 px-6 py-6"
      >
        <PasswordField
          id="current-password"
          label="Mật khẩu hiện tại"
          value={form.oldPassword}
          visible={visibleFields.currentPassword}
          autoComplete="current-password"
          onChange={(value) =>
            setForm((current) => ({ ...current, oldPassword: value }))
          }
          onToggleVisibility={() =>
            setVisibleFields((current) => ({
              ...current,
              currentPassword: !current.currentPassword,
            }))
          }
          onBlur={() => markTouched("currentPassword")}
          error={
            touched.currentPassword && currentPasswordEmpty
              ? "Vui lòng nhập mật khẩu hiện tại."
              : undefined
          }
        />
        <PasswordField
          id="new-password"
          label="Mật khẩu mới"
          value={form.newPassword}
          visible={visibleFields.newPassword}
          autoComplete="new-password"
          minLength={8}
          onChange={(value) =>
            setForm((current) => ({ ...current, newPassword: value }))
          }
          onToggleVisibility={() =>
            setVisibleFields((current) => ({
              ...current,
              newPassword: !current.newPassword,
            }))
          }
          onBlur={() => markTouched("newPassword")}
          error={
            touched.newPassword && newPasswordEmpty
              ? "Vui lòng nhập mật khẩu mới."
              : (touched.newPassword || form.newPassword.length > 0) &&
                  newPasswordTooShort
              ? "Mật khẩu mới phải có ít nhất 8 ký tự."
              : (touched.newPassword || form.newPassword.length > 0) &&
                  !newPasswordHasUppercase
              ? "Mật khẩu mới phải có ít nhất 1 chữ hoa."
              : (touched.newPassword || form.newPassword.length > 0) &&
                  !newPasswordHasNumber
              ? "Mật khẩu mới phải có ít nhất 1 chữ số."
              : (touched.newPassword || form.newPassword.length > 0) &&
                  !newPasswordHasSpecialCharacter
              ? "Mật khẩu mới phải có ít nhất 1 ký tự đặc biệt."
              : (touched.newPassword || form.newPassword.length > 0) &&
                  reusesCurrentPassword
              ? "Mật khẩu mới phải khác mật khẩu hiện tại."
              : undefined
          }
        />
        <PasswordField
          id="confirm-password"
          label="Nhập lại mật khẩu mới"
          value={confirmPassword}
          visible={visibleFields.confirmPassword}
          autoComplete="new-password"
          minLength={8}
          onChange={setConfirmPassword}
          onToggleVisibility={() =>
            setVisibleFields((current) => ({
              ...current,
              confirmPassword: !current.confirmPassword,
            }))
          }
          onBlur={() => markTouched("confirmPassword")}
          error={
            touched.confirmPassword && confirmPasswordEmpty
              ? "Vui lòng nhập lại mật khẩu mới."
              : (touched.confirmPassword || confirmPassword.length > 0) &&
                  confirmPasswordTooShort
              ? "Mật khẩu xác nhận phải có ít nhất 8 ký tự."
              : (touched.confirmPassword || confirmPassword.length > 0) &&
                  passwordsDoNotMatch
              ? "Mật khẩu xác nhận không khớp với mật khẩu mới."
              : undefined
          }
        />

        {error && (
          <p role="alert" className="body-copy rounded-lg bg-red-50 px-4 py-3 text-red-700">
            {error}
          </p>
        )}
        {isFormInvalid && !isSubmitting && (
          <p className="caption-copy text-slate-500">
            Nhập đủ thông tin và đáp ứng các điều kiện để lưu mật khẩu.
          </p>
        )}

        <div className="flex justify-end gap-3 border-t border-slate-100 pt-5">
          {isMandatory && onLogout && (
            <button type="button" onClick={onLogout} className="button-secondary">Đăng xuất</button>
          )}
          {!isMandatory && (
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="button-secondary"
            >
              Hủy
            </button>
          )}
          <button
            type="submit"
            disabled={isSubmitting || isFormInvalid}
            className="button-primary"
          >
            {isSubmitting && <Loader2 size={16} className="animate-spin" />}
            {isSubmitting ? "Đang cập nhật..." : "Lưu mật khẩu"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
