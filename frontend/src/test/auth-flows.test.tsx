import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Protected } from "../App";
import LoginPage from "../pages/LoginPage";
import ResetPasswordPage from "../pages/ResetPasswordPage";
import { ShellProvider } from "../app/ThemeLangProvider";
import { AuthProvider } from "../lib/auth";
import { api } from "../lib/api";

const wrap = (ui: React.ReactNode, path = "/") => render(
  <ShellProvider><AuthProvider><MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter></AuthProvider></ShellProvider>);

beforeEach(() => { localStorage.setItem("lang", "en"); });

describe("forgot password (login page)", () => {
  it("sends only the e-mail and shows the same neutral message", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: { message: "x" } });
    wrap(<Routes><Route path="/" element={<LoginPage />} /></Routes>);
    await userEvent.click(await screen.findByRole("button", { name: /forgot password/i }));
    await userEvent.type(screen.getByLabelText(/email/i), "someone@example.com");
    await userEvent.click(screen.getByRole("button", { name: /send reset link/i }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/auth/forgot-password", { email: "someone@example.com" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/if an account/i);
    expect(Object.keys(post.mock.calls[0][1] as object)).toEqual(["email"]);   // body carries only the e-mail
  });
});

describe("reset password page", () => {
  const page = (qs: string) => wrap(<Routes><Route path="/reset-password" element={<ResetPasswordPage />} /><Route path="/login" element={<div>login-page</div>} /></Routes>, `/reset-password${qs}`);

  it("rejects an incomplete link", async () => {
    page("");
    expect(await screen.findByRole("alert")).toHaveTextContent(/invalid or incomplete/i);
  });

  it("blocks mismatching passwords without calling the API", async () => {
    const post = vi.spyOn(api, "post");
    page("?email=a%40b.com&token=abc");
    await userEvent.type(screen.getByLabelText("New password"), "Aaaa@1234");
    await userEvent.type(screen.getByLabelText("Confirm password"), "Different@1");
    await userEvent.click(screen.getByRole("button", { name: /confirm/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/do not match/i);
    expect(post).not.toHaveBeenCalled();
  });

  it("submits e-mail + token + new password and removes the token from the address bar", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    page("?email=a%40b.com&token=abc%2Bdef");
    await userEvent.type(screen.getByLabelText("New password"), "Aaaa@1234");
    await userEvent.type(screen.getByLabelText("Confirm password"), "Aaaa@1234");
    await userEvent.click(screen.getByRole("button", { name: /confirm/i }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/auth/reset-password", { email: "a@b.com", token: "abc+def", newPassword: "Aaaa@1234" }));
    expect(window.location.search).not.toContain("token");
  });

  it("shows the server error for an invalid/expired token", async () => {
    vi.spyOn(api, "post").mockRejectedValue({ response: { status: 400, data: { detail: "The reset link is invalid or has expired." } } });
    page("?email=a%40b.com&token=bad");
    await userEvent.type(screen.getByLabelText("New password"), "Aaaa@1234");
    await userEvent.type(screen.getByLabelText("Confirm password"), "Aaaa@1234");
    await userEvent.click(screen.getByRole("button", { name: /confirm/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/invalid or has expired/i);
  });
});

describe("protected routes", () => {
  const tree = () => (
    <Routes>
      <Route path="/login" element={<div>login-page</div>} /><Route path="/dashboard" element={<div>dashboard-page</div>} />
      <Route path="/settings" element={<Protected admin><div>admin-page</div></Protected>} />
    </Routes>);
  it("sends anonymous users to /login", async () => { wrap(tree(), "/settings"); expect(await screen.findByText("login-page")).toBeInTheDocument(); });
  it("keeps non-admins out of admin pages", async () => {
    localStorage.setItem("access", "t"); localStorage.setItem("user", JSON.stringify({ id: "1", email: "r@x.com", fullName: "R", role: "Rep", organizationId: "o" }));
    wrap(tree(), "/settings"); expect(await screen.findByText("dashboard-page")).toBeInTheDocument();
  });
  it("lets admins in", async () => {
    localStorage.setItem("access", "t"); localStorage.setItem("user", JSON.stringify({ id: "1", email: "a@x.com", fullName: "A", role: "Admin", organizationId: "o" }));
    wrap(tree(), "/settings"); expect(await screen.findByText("admin-page")).toBeInTheDocument();
  });
});
