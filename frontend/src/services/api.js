// Unified API Client Service for Apotek Hadinata

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:3000/api"
).replace(/\/+$/, "");

export const getToken = () => localStorage.getItem("apotek_token");
export const setToken = (token) => localStorage.setItem("apotek_token", token);
export const removeToken = () => localStorage.removeItem("apotek_token");

export const getUser = () => {
  const userStr = localStorage.getItem("apotek_user");
  try {
    return userStr ? JSON.parse(userStr) : null;
  } catch {
    return null;
  }
};
export const setUser = (user) => localStorage.setItem("apotek_user", JSON.stringify(user));
export const removeUser = () => localStorage.removeItem("apotek_user");

const SESSION_INVALID_CODES = new Set([
  "SESSION_MISSING",
  "SESSION_EXPIRED",
  "SESSION_INVALID",
  "ACCOUNT_DISABLED",
]);

let lastSessionExpiredAt = 0;

async function request(endpoint, options = {}) {
  const token = getToken();
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(options.headers || {}),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const errorMsg = data?.message || data?.error || `HTTP Error ${response.status}`;
    const isAuthCredentialEndpoint =
      endpoint.startsWith("/auth/login") || endpoint.startsWith("/auth/password");
    const isSessionInvalid =
      Boolean(token) &&
      (SESSION_INVALID_CODES.has(data?.code) ||
        (response.status === 401 && !isAuthCredentialEndpoint));

    if (isSessionInvalid) {
      removeToken();
      removeUser();
      const now = Date.now();
      if (typeof window !== "undefined" && now - lastSessionExpiredAt > 1500) {
        lastSessionExpiredAt = now;
        window.dispatchEvent(
          new CustomEvent("apotek:session-expired", {
            detail: { message: errorMsg },
          })
        );
      }
    }

    throw new Error(errorMsg);
  }

  return data;
}

export const api = {
  // Auth
  requestRegisterOtp: (body) => request("/auth/register/request-otp", { method: "POST", body: JSON.stringify(body) }),
  register: (body) => request("/auth/register", { method: "POST", body: JSON.stringify(body) }),
  login: (body) => request("/auth/login", { method: "POST", body: JSON.stringify(body) }),
  forgotPassword: (body) => request("/auth/forgot-password", { method: "POST", body: JSON.stringify(body) }),
  verifyResetOtp: (body) => request("/auth/verify-reset-otp", { method: "POST", body: JSON.stringify(body) }),
  resetPassword: (body) => request("/auth/reset-password", { method: "POST", body: JSON.stringify(body) }),
  getProfile: () => request("/auth/profile"),
  updateProfile: (body) => request("/auth/profile", { method: "PUT", body: JSON.stringify(body) }),
  changePassword: (body) => request("/auth/password", { method: "PUT", body: JSON.stringify(body) }),

  // Categories
  getCategories: () => request("/categories"),
  getCategoryById: (id) => request(`/categories/${id}`),
  createCategory: (body) => request("/categories", { method: "POST", body: JSON.stringify(body) }),
  updateCategory: (id, body) => request(`/categories/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteCategory: (id) => request(`/categories/${id}`, { method: "DELETE" }),

  // Medicines, Image Upload & FEFO Batches / Stock Logs
  getMedicines: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/medicines${query ? `?${query}` : ""}`);
  },
  getMedicineById: (id) => request(`/medicines/${id}`),
  uploadMedicineImage: (file) => {
    const formData = new FormData();
    formData.append("image", file);
    return request("/medicines/upload-image", { method: "POST", body: formData });
  },
  createMedicine: (body) => request("/medicines", { method: "POST", body: JSON.stringify(body) }),
  updateMedicine: (id, body) => request(`/medicines/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteMedicine: (id) => request(`/medicines/${id}`, { method: "DELETE" }),

  getStockLogs: () => request("/medicines/stock-logs"),
  getExpiredBatches: (withinDays = 0) => request(`/medicines/expired-batches?within_days=${withinDays}`),
  addMedicineBatch: (body) => request("/medicines/batches", { method: "POST", body: JSON.stringify(body) }),
  pullExpiredBatch: (batchId) => request(`/medicines/batches/${batchId}/pull`, { method: "PUT" }),
  updateMedicineBatch: (batchId, body) => request(`/medicines/batches/${batchId}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteMedicineBatch: (batchId) => request(`/medicines/batches/${batchId}`, { method: "DELETE" }),

  // Cart
  getCart: () => request("/cart"),
  addToCart: (medicine_id, quantity) => request("/cart", { method: "POST", body: JSON.stringify({ medicine_id, quantity }) }),
  updateCart: (id, quantity) => request(`/cart/${id}`, { method: "PUT", body: JSON.stringify({ quantity }) }),
  removeFromCart: (id) => request(`/cart/${id}`, { method: "DELETE" }),
  clearCart: () => request("/cart", { method: "DELETE" }),

  // Orders & Midtrans Verification
  checkoutOnline: (body) => request("/checkout/online", { method: "POST", body: JSON.stringify(body) }),
  getMyOrders: () => request("/orders/my-history"),
  getAllOrders: () => request("/orders"),
  getOrderById: (id) => request(`/orders/${id}`),
  verifyOrderPayment: (id, simulate_sandbox = false, channel = null) =>
    request(`/orders/${id}/verify-payment`, {
      method: "POST",
      body: JSON.stringify(channel ? { simulate_sandbox, channel } : { simulate_sandbox }),
    }),
  updateOrderStatus: (id, order_status, payment_status) =>
    request(`/orders/${id}/status`, {
      method: "PUT",
      body: JSON.stringify(payment_status ? { order_status, payment_status } : { order_status }),
    }),
  confirmFailedPackageReturn: (id) => request(`/orders/${id}/confirm-return`, { method: "PUT" }),
  cancelMyOrder: (id, cancel_reason) =>
    request(`/orders/${id}/cancel`, {
      method: "POST",
      body: JSON.stringify({ cancel_reason }),
    }),

  // Shipping & Delivery Batches
  estimateShipping: (body) => request("/shipping/estimate", { method: "POST", body: JSON.stringify(body) }),
  geocodeAddress: (q) => request(`/shipping/geocode?q=${encodeURIComponent(q)}`),
  reverseGeocode: (lat, lng) =>
    request(`/shipping/reverse-geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`),
  uploadDeliveryProof: (file) => {
    const formData = new FormData();
    formData.append("image", file);
    return request("/shipping/upload-proof", { method: "POST", body: formData });
  },
  updateCourierStatus: (courier_status) =>
    request("/shipping/courier-status", { method: "PUT", body: JSON.stringify({ courier_status }) }),
  getAvailableJobs: () => request("/shipping/jobs"),
  getMyShipments: () => request("/shipping/my-shipments"),
  claimDeliveryWave: (batchId) => request(`/shipping/waves/${batchId}/claim`, { method: "PUT" }),
  pickupShipping: (id) => request(`/shipping/${id}/pickup`, { method: "PUT" }),
  updateShippingStatus: (id, shipping_status, extra = undefined) => {
    const body =
      typeof extra === "string"
        ? { shipping_status, failure_reason: extra }
        : extra && typeof extra === "object"
        ? { shipping_status, ...extra }
        : { shipping_status };
    return request(`/shipping/${id}/status`, {
      method: "PUT",
      body: JSON.stringify(body),
    });
  },
  getDeliveryBatches: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/shipping/delivery-batches${query ? `?${query}` : ""}`);
  },

  // Address Book (CustomerAddresses)
  getMyAddresses: () => request("/addresses"),
  createAddress: (body) => request("/addresses", { method: "POST", body: JSON.stringify(body) }),
  updateAddress: (id, body) => request(`/addresses/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  setDefaultAddress: (id) => request(`/addresses/${id}/default`, { method: "PUT" }),
  deleteAddress: (id) => request(`/addresses/${id}`, { method: "DELETE" }),

  // Dynamic Pharmacy Settings (SystemSettings)
  getPublicSettings: () => request("/settings"),
  getAllSettingsAdmin: () => request("/settings/admin"),
  updateSettings: (settingsMap) => request("/settings", { method: "PUT", body: JSON.stringify(settingsMap) }),

  // User & Courier Management (Users)
  getAllUsers: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/users${query ? `?${query}` : ""}`);
  },
  createUserByAdmin: (body) => request("/users", { method: "POST", body: JSON.stringify(body) }),
  updateUserByAdmin: (id, body) => request(`/users/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  updateUserRole: (id, role) => request(`/users/${id}/role`, { method: "PUT", body: JSON.stringify({ role }) }),
  resetCourierPassword: (id, new_password) =>
    request(`/users/${id}/reset-password`, { method: "PUT", body: JSON.stringify({ new_password }) }),

  // Activity Logs Audit Trail (ActivityLogs)
  getActivityLogs: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/activity-logs${query ? `?${query}` : ""}`);
  },

  // Chat
  sendMessage: (body) => request("/chats/message", { method: "POST", body: JSON.stringify(body) }),
  getChatHistory: () => request("/chats/history"),
  getAdminChatRooms: () => request("/chats/admin/rooms"),
  getAdminChatHistory: (roomId) => request(`/chats/admin/history/${roomId}`),
  endChatSession: (roomId) => request(`/chats/admin/rooms/${roomId}/end`, { method: "DELETE" }),

  // Notifications
  getNotifications: () => request("/notifications"),
  markNotificationRead: (id) => request(`/notifications/${id}/read`, { method: "PUT" }),
  markAllNotificationsRead: () => request("/notifications/read-all", { method: "PUT" }),
  deleteNotification: (id) => request(`/notifications/${id}`, { method: "DELETE" }),
  deleteAllNotifications: () => request("/notifications", { method: "DELETE" }),
};
