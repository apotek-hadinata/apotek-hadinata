"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. PasswordResetTokens table (20th database entity)
    const existingTables = await queryInterface.showAllTables();
    const hasResetTable = existingTables.some(
      (t) => String(t).toLowerCase() === "passwordresettokens"
    );

    if (!hasResetTable) {
      await queryInterface.createTable("PasswordResetTokens", {
        id: {
          type: Sequelize.INTEGER,
          allowNull: false,
          autoIncrement: true,
          primaryKey: true,
        },
        user_id: {
          type: Sequelize.INTEGER,
          allowNull: false,
          references: { model: "Users", key: "id" },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
        },
        token: {
          type: Sequelize.STRING,
          allowNull: false,
          unique: true,
        },
        expires_at: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        used_at: {
          type: Sequelize.DATE,
          allowNull: true,
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
      });
    }

    // 2. Users: standardize 3 roles ('admin','user','kurir') + add courier_status
    await queryInterface.sequelize.query(
      "UPDATE `Users` SET `role` = 'user' WHERE `role` = 'pelanggan'"
    );
    await queryInterface.changeColumn("Users", "role", {
      type: Sequelize.ENUM("admin", "user", "kurir"),
      allowNull: false,
      defaultValue: "user",
    });

    const usersDesc = await queryInterface.describeTable("Users");
    if (!usersDesc.courier_status) {
      await queryInterface.addColumn("Users", "courier_status", {
        type: Sequelize.ENUM("available", "on_delivery"),
        allowNull: true,
        defaultValue: null,
      });
      await queryInterface.sequelize.query(
        "UPDATE `Users` SET `courier_status` = 'available' WHERE `role` = 'kurir' AND `courier_status` IS NULL"
      );
    }

    // 3. Medicines: add is_non_prescription
    const medDesc = await queryInterface.describeTable("Medicines");
    if (!medDesc.is_non_prescription) {
      await queryInterface.addColumn("Medicines", "is_non_prescription", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      });
    }

    // 4. Payments: remove POS 'CASH', align to 'MIDTRANS', 'QRIS', 'COD'
    await queryInterface.sequelize.query(
      "UPDATE `Payments` SET `payment_method` = 'COD' WHERE `payment_method` = 'CASH'"
    );
    await queryInterface.changeColumn("Payments", "payment_method", {
      type: Sequelize.ENUM("MIDTRANS", "QRIS", "COD"),
      allowNull: false,
      defaultValue: "MIDTRANS",
    });

    // 5. Shippings: add route_order
    const shipDesc = await queryInterface.describeTable("Shippings");
    if (!shipDesc.route_order) {
      await queryInterface.addColumn("Shippings", "route_order", {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 1,
      });
    }

    // 6. DeliveryBatches: support 2 shifts + 30-min wave timer & max_quota 15
    const batchDesc = await queryInterface.describeTable("DeliveryBatches");
    if (!batchDesc.wave_number) {
      await queryInterface.addColumn("DeliveryBatches", "wave_number", {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 1,
      });
    }
    if (!batchDesc.start_time) {
      await queryInterface.addColumn("DeliveryBatches", "start_time", {
        type: Sequelize.STRING(10),
        allowNull: true,
      });
    }
    if (!batchDesc.end_time) {
      await queryInterface.addColumn("DeliveryBatches", "end_time", {
        type: Sequelize.STRING(10),
        allowNull: true,
      });
    }
    if (!batchDesc.wave_started_at) {
      await queryInterface.addColumn("DeliveryBatches", "wave_started_at", {
        type: Sequelize.DATE,
        allowNull: true,
      });
    }
    if (!batchDesc.dispatch_trigger) {
      await queryInterface.addColumn("DeliveryBatches", "dispatch_trigger", {
        type: Sequelize.ENUM("timer_30m", "quota_full", "shift_close"),
        allowNull: true,
      });
    }
    if (!batchDesc.status) {
      await queryInterface.addColumn("DeliveryBatches", "status", {
        type: Sequelize.ENUM("collecting", "ready", "waiting_courier", "dispatching", "done"),
        allowNull: false,
        defaultValue: "collecting",
      });
    }

    await queryInterface.changeColumn("DeliveryBatches", "capacity", {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 15,
    });

    // Update unique index from (delivery_date, batch_number) to (delivery_date, batch_number, wave_number)
    const indexes = await queryInterface.showIndex("DeliveryBatches");
    const hasOldIdx = indexes.some((i) => i.name === "delivery_batches_date_batch_unique");
    if (hasOldIdx) {
      await queryInterface.removeIndex("DeliveryBatches", "delivery_batches_date_batch_unique");
    }
    const hasNewIdx = indexes.some((i) => i.name === "delivery_batches_date_shift_wave_unique");
    if (!hasNewIdx) {
      await queryInterface.addIndex("DeliveryBatches", ["delivery_date", "batch_number", "wave_number"], {
        name: "delivery_batches_date_shift_wave_unique",
        unique: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    const indexes = await queryInterface.showIndex("DeliveryBatches");
    if (indexes.some((i) => i.name === "delivery_batches_date_shift_wave_unique")) {
      await queryInterface.removeIndex("DeliveryBatches", "delivery_batches_date_shift_wave_unique");
    }
    await queryInterface.dropTable("PasswordResetTokens");
  },
};

