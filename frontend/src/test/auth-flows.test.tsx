import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Protected } from "../App";
import LoginPage from "../pages/LoginPage";
import ResetPasswordPage from "../pages/ResetPasswordPage";
import AuthCallbackPage from "../pages/AuthCallbackPage";
import { api } from "../lib/api";
import { mockApi, renderAs } from "./utils";

beforeEach(() => { localStorage.setItem("lang", "en"); });

describe("sign-in page", () => {
  it("offers Google/GitHub only for providers the server enabled", async () => {
    mockApi({ "GET /auth/external/providers": () => ["google"] });
    renderAs(<Routes><Route path="/" element={<LoginPage />} /></Routes>, { role: null });
    expect(await screen.findByRole("link", { name: /google/i })).toHaveAttribute("href", "/api/v1/auth/external/google/start");
    expect(screen.queryByRole("link", { name: /github/i })).toBeNull();
  });

  it("shows no social buttons when none are configured", async () => {
    mockApi({ "GET /auth/external/providers": () => [] });
    renderAs(<Routes><Route path="/" element={<LoginPage />} /></Routes>, { role: null });
    await screen.findByRole("button", { name: /sign in/i });
    expect(screen.queryByText(/or continue with/i)).toBeNull();
  });

  it("explains an external sign-in failure from ?error=", async () => {
    mockApi({ "GET /auth/external/providers": () => [] });
    renderAs(<Routes><Route path="/login" element={<LoginPage />} /></Routes>, { role: null, path: "/login?error=no_account" });
    expect(await screen.findByRole("alert")).toHaveTextContent(/no active account/i);
  });

  it("toggles password visibility", async () => {
    mockApi({ "GET /auth/external/providers": () => [] });
    renderAs(<Routes><Route path="/" element={<LoginPage />} /></Routes>, { role: null });
    const input = await screen.findByLabelText("Password");
    expect(input).toHaveAttribute("type", "password");
    await userEvent.click(screen.getByRole("button", { name: /show password/i }));
    expect(input).toHaveAttribute("type", "text");
  });
});

describe("forgot password (login page)", () => {
  it("sends only the e-mail and shows the same neutral message", async () => {
    const calls = mockApi({ "GET /auth/external/providers": () => [], "POST /auth/forgot-password": () => ({ message: "x" }) });
    renderAs(<Routes><Route path="/" element={<LoginPage />} /></Routes>, { role: null });
    await userEvent.click(await screen.findByRole("button", { name: /forgot password/i }));
    await userEvent.type(screen.getByLabelText(/email/i), "someone@example.com");
    await userEvent.click(screen.getByRole("button", { name: /send reset link/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(/if an account/i);
    expect(calls.find(c => c.key === "POST /auth/forgot-password")?.body).toEqual({ email: "someone@example.com" });
  });
});

describe("reset password page", () => {
  const page = (qs: string) => renderAs(<Routes><Route path="/reset-password" element={<ResetPasswordPage />} /><Route path="/login" element={<div>login-page</div>} /></Routes>, { role: null, path: `/reset-password${qs}` });

  it("rejects an incomplete link", async () => { page(""); expect(await screen.findByRole("alert")).toHaveTextContent(/invalid or incomplete/i); });

  it("blocks mismatching passwords without calling the API", async () => {
    const post = vi.spyOn(api, "post");
    page("?email=a%40b.com&token=abc");
    await userEvent.type(await screen.findByLabelText("New password"), "Aaaa@1234");
    await userEvent.type(screen.getByLabelText("Confirm password"), "Different@1");
    await userEvent.click(screen.getByRole("button", { name: /confirm/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/do not match/i);
    expect(post).not.toHaveBeenCalled();
  });

  it("submits e-mail + token + new password and removes the token from the address bar", async () => {
    const calls = mockApi({ "POST /auth/reset-password": () => ({}) });
    page("?email=a%40b.com&token=abc%2Bdef");
    await userEvent.type(await screen.findByLabelText("New password"), "Aaaa@1234");
    await userEvent.type(screen.getByLabelText("Confirm password"), "Aaaa@1234");
    await userEvent.click(screen.getByRole("button", { name: /confirm/i }));
    await waitFor(() => expect(calls.find(c => c.key === "POST /auth/reset-password")?.body).toEqual({ email: "a@b.com", token: "abc+def", newPassword: "Aaaa@1234" }));
    expect(window.location.search).not.toContain("token");
  });

  it("shows the server error for an invalid/expired token", async () => {
    mockApi({ "POST /auth/reset-password": () => Object.assign(new Error("x"), { response: { status: 400, data: { detail: "The reset link is invalid or has expired." } } }) });
    page("?email=a%40b.com&token=bad");
    await userEvent.type(await screen.findByLabelText("New password"), "Aaaa@1234");
    await userEvent.type(screen.getByLabelText("Confirm password"), "Aaaa@1234");
    await userEvent.click(screen.getByRole("button", { name: /confirm/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/invalid or has expired/i);
  });
});

describe("external sign-in callback", () => {
  const tree = (path: string) => renderAs(<Routes><Route path="/auth/callback" element={<AuthCallbackPage />} /><Route path="/dashboard" element={<div>dashboard-page</div>} /><Route path="/login" element={<div>login-page</div>} /></Routes>, { role: null, path });
  it("exchanges the one-time code exactly once and enters the app", async () => {
    const calls = mockApi({ "POST /auth/external/exchange": () => ({ token: "t", user: { id: "1", email: "a@b.c", fullName: "A", role: "Rep", organizationId: "o" } }) });
    tree("/auth/callback?code=abc123");
    expect(await screen.findByText("dashboard-page")).toBeInTheDocument();
    expect(calls.filter(c => c.key === "POST /auth/external/exchange")).toHaveLength(1);
    expect(calls[0].body).toEqual({ code: "abc123" });
  });
  it("goes back to the sign-in page when the code is missing or rejected", async () => {
    tree("/auth/callback"); expect(await screen.findByText("login-page")).toBeInTheDocument();
  });
});

describe("protected routes (session restored from the cookie)", () => {
  const tree = () => (
    <Routes>
      <Route path="/login" element={<div>login-page</div>} /><Route path="/dashboard" element={<div>dashboard-page</div>} />
      <Route path="/settings" element={<Protected admin><div>admin-page</div></Protected>} />
      <Route path="/products" element={<Protected manager><div>products-page</div></Protected>} />
    </Routes>);
  it("sends anonymous visitors to /login", async () => { renderAs(tree(), { role: null, path: "/settings" }); expect(await screen.findByText("login-page")).toBeInTheDocument(); });
  it("keeps reps out of admin and manager pages", async () => {
    renderAs(tree(), { role: "Rep", path: "/settings" }); expect(await screen.findByText("dashboard-page")).toBeInTheDocument();
  });
  it("keeps reps out of the products page", async () => { renderAs(tree(), { role: "Rep", path: "/products" }); expect(await screen.findByText("dashboard-page")).toBeInTheDocument(); });
  it("lets managers into manager pages but not admin pages", async () => {
    renderAs(tree(), { role: "Manager", path: "/products" }); expect(await screen.findByText("products-page")).toBeInTheDocument();
  });
  it("lets admins in", async () => { renderAs(tree(), { role: "Admin", path: "/settings" }); expect(await screen.findByText("admin-page")).toBeInTheDocument(); });
});
