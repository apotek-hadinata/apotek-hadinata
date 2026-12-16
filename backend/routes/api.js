"use strict";
const express = require("express");
const router = express.Router();

const { authenticateToken, isAdmin, isCourier, isCustomer } = require("../middleware/authMiddleware");
const { uploadMedicinePhoto, uploadDeliveryProof } = require("../middleware/uploadMiddleware");

const {
  validateRegister,
  validateLogin,
  validateForgotPassword,
  validateVerifyResetOtp,
  validateResetPassword,
} = require("../middleware/validators/authValidator");
const { validateCategory } = require("../middleware/validators/categoryValidator");
const { validateMedicine, validateBatch } = require("../middleware/validators/medicineValidator");
const { validateCart } = require("../middleware/validators/cartValidator");
const { validateOnlineCheckout } = require("../middleware/validators/orderValidator");

const authController = require("../controllers/authController");
const categoryController = require("../controllers/categoryController");
const medicineController = require("../controllers/medicineController");
const cartController = require("../controllers/cartController");
const orderController = require("../controllers/orderController");
const webhookController = require("../controllers/webhookController");
const shippingController = require("../controllers/shippingController");
const chatController = require("../controllers/chatController");
const notificationController = require("../controllers/notificationController");
const addressController = require("../controllers/addressController");
const settingController = require("../controllers/settingController");
const activityLogController = require("../controllers/activityLogController");
const userController = require("../controllers/userController");

// --- AUTHENTICATION, PROFILE & LUPA/RESET PASSWORD ---
router.post("/auth/register/request-otp", authController.requestRegisterOtp);
router.post("/auth/register", validateRegister, authController.register);
router.post("/auth/login", validateLogin, authController.login);
router.post("/auth/forgot-password", validateForgotPassword, authController.forgotPassword);
router.post("/auth/verify-reset-otp", validateVerifyResetOtp, authController.verifyResetOtp);
router.post("/auth/reset-password", validateResetPassword, authController.resetPassword);
router.get("/auth/profile", authenticateToken, authController.getProfile);
router.put("/auth/profile", authenticateToken, authController.updateProfile);
router.put("/auth/password", authenticateToken, authController.changePassword);

// --- USER & COURIER MANAGEMENT (ADMIN) ---
router.get("/users", authenticateToken, isAdmin, userController.getAllUsers);
router.post("/users", authenticateToken, isAdmin, userController.createUserByAdmin);
router.put("/users/:id", authenticateToken, isAdmin, userController.updateUserByAdmin);
router.put("/users/:id/role", authenticateToken, isAdmin, userController.updateUserRole);
router.put("/users/:id/reset-password", authenticateToken, isAdmin, userController.resetCourierPassword);

// --- CUSTOMER ADDRESS BOOK (BUKU ALAMAT PELANGGAN) ---
router.get("/addresses", authenticateToken, isCustomer, addressController.getMyAddresses);
router.post("/addresses", authenticateToken, isCustomer, addressController.createAddress);
router.put("/addresses/:id", authenticateToken, isCustomer, addressController.updateAddress);
router.put("/addresses/:id/default", authenticateToken, isCustomer, addressController.setDefaultAddress);
router.delete("/addresses/:id", authenticateToken, isCustomer, addressController.deleteAddress);

// --- SYSTEM SETTINGS (KUOTA SHIFT, TIMER SHIFT & ONGKIR) ---
router.get("/settings", settingController.getPublicSettings);
router.get("/settings/admin", authenticateToken, isAdmin, settingController.getAllSettingsAdmin);
router.put("/settings", authenticateToken, isAdmin, settingController.updateSettings);

// --- AUDIT ACTIVITY LOGS ---
router.get("/activity-logs", authenticateToken, isAdmin, activityLogController.getActivityLogs);

// --- CATEGORY (OBAT) ---
router.get("/categories", categoryController.getAllCategories);
router.get("/categories/:id", categoryController.getCategoryById);
router.post("/categories", authenticateToken, isAdmin, validateCategory, categoryController.createCategory);
router.put("/categories/:id", authenticateToken, isAdmin, validateCategory, categoryController.updateCategory);
router.delete("/categories/:id", authenticateToken, isAdmin, categoryController.deleteCategory);

// --- MEDICINE, PHOTO UPLOAD, FEFO BATCHES & INVENTORY KADALUWARSA ---
router.get("/medicines", medicineController.getAllMedicines);
router.get("/medicines/stock-logs", authenticateToken, isAdmin, medicineController.getStockLogs);
router.get("/medicines/expired-batches", authenticateToken, isAdmin, medicineController.getExpiredBatches);
router.post(
  "/medicines/upload-image",
  authenticateToken,
  isAdmin,
  uploadMedicinePhoto.single("image"),
  medicineController.uploadMedicineImage
);
router.post("/medicines/batches", authenticateToken, isAdmin, validateBatch, medicineController.addMedicineBatch);
router.put("/medicines/batches/:batchId/pull", authenticateToken, isAdmin, medicineController.pullExpiredBatch);
router.put("/medicines/batches/:batchId", authenticateToken, isAdmin, medicineController.updateMedicineBatch);
router.delete("/medicines/batches/:batchId", authenticateToken, isAdmin, medicineController.deleteMedicineBatch);

router.get("/medicines/:id", medicineController.getMedicineById);
router.post("/medicines", authenticateToken, isAdmin, validateMedicine, medicineController.createMedicine);
router.put("/medicines/:id", authenticateToken, isAdmin, validateMedicine, medicineController.updateMedicine);
router.delete("/medicines/:id", authenticateToken, isAdmin, medicineController.deleteMedicine);

// --- SHOPPING CART (KERANJANG) ---
router.post("/cart", authenticateToken, isCustomer, validateCart, cartController.addToCart);
router.get("/cart", authenticateToken, isCustomer, cartController.getCart);
router.put("/cart/:id", authenticateToken, isCustomer, cartController.updateCartQuantity);
router.delete("/cart/:id", authenticateToken, isCustomer, cartController.removeFromCart);
router.delete("/cart", authenticateToken, isCustomer, cartController.clearCart);

// --- ONLINE CHECKOUT, ACC ADMIN & MIDTRANS ---
router.post("/checkout/online", authenticateToken, isCustomer, validateOnlineCheckout, orderController.createOnlineOrder);
router.get("/orders", authenticateToken, isAdmin, orderController.getAllOrders);
router.get("/orders/my-history", authenticateToken, isCustomer, orderController.getMyOrders);
router.post("/orders/:id/verify-payment", authenticateToken, orderController.verifyOrderPayment);
router.post("/orders/:id/cancel", authenticateToken, isCustomer, orderController.cancelMyOrder);
router.get("/orders/:id", authenticateToken, orderController.getOrderById);
router.put("/orders/:id/status", authenticateToken, isAdmin, orderController.updateOrderStatus);
router.put("/orders/:id/confirm-return", authenticateToken, isAdmin, orderController.confirmFailedPackageReturn);
router.post("/webhooks/midtrans", webhookController.handleMidtransNotification);

// --- SHIPPING LOGISTICS, COURIER TOGGLE & SHIFT WAVES ---
router.post("/shipping/estimate", authenticateToken, shippingController.estimateShipping);
router.get("/shipping/geocode", authenticateToken, shippingController.geocodeAddress);
router.get("/shipping/reverse-geocode", authenticateToken, shippingController.reverseGeocode);
router.post(
  "/shipping/upload-proof",
  authenticateToken,
  isCourier,
  uploadDeliveryProof.single("image"),
  shippingController.uploadDeliveryProof
);
router.put("/shipping/courier-status", authenticateToken, isCourier, shippingController.updateCourierStatus);
router.get("/shipping/jobs", authenticateToken, isCourier, shippingController.getAvailableJobs);
router.get("/shipping/my-shipments", authenticateToken, isCourier, shippingController.getMyShipments);
router.get("/shipping/delivery-batches", authenticateToken, isCourier, shippingController.getDeliveryBatches);
router.put("/shipping/waves/:batchId/claim", authenticateToken, isCourier, shippingController.claimDeliveryWave);
router.put("/shipping/:id/pickup", authenticateToken, isCourier, shippingController.pickupOrder);
router.put("/shipping/:id/status", authenticateToken, isCourier, shippingController.updateShippingStatus);

// --- CUSTOMER SERVICE CHAT ---
router.post("/chats/message", authenticateToken, chatController.sendMessage);
router.get("/chats/history", authenticateToken, chatController.getChatHistory);
router.get("/chats/admin/rooms", authenticateToken, isAdmin, chatController.getAdminChatRooms);
router.get("/chats/admin/history/:roomId", authenticateToken, isAdmin, chatController.getChatHistory);
router.delete("/chats/admin/rooms/:roomId/end", authenticateToken, isAdmin, chatController.endChatSession);

// --- NOTIFICATIONS SYSTEM ---
router.get("/notifications", authenticateToken, notificationController.getMyNotifications);
router.put("/notifications/:id/read", authenticateToken, notificationController.markAsRead);
router.put("/notifications/read-all", authenticateToken, notificationController.markAllAsRead);
router.delete("/notifications", authenticateToken, notificationController.deleteAllNotifications);
router.delete("/notifications/:id", authenticateToken, notificationController.deleteNotification);

module.exports = router;
