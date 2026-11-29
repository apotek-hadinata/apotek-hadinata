"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Users table parity (AD-P01..P04, AD-A01, AD-A07, AD-A08, AD-K01)
    const usersDesc = await queryInterface.describeTable("Users");

    if (!usersDesc.is_active) {
      await queryInterface.addColumn("Users", "is_active", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      });
    }
    if (!usersDesc.cod_blocked) {
      await queryInterface.addColumn("Users", "cod_blocked", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
    if (!usersDesc.license_plate) {
      await queryInterface.addColumn("Users", "license_plate", {
        type: Sequelize.STRING(30),
        allowNull: true,
        defaultValue: null,
      });
    }
    if (!usersDesc.failed_login_attempts) {
      await queryInterface.addColumn("Users", "failed_login_attempts", {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      });
    }
    if (!usersDesc.locked_until) {
      await queryInterface.addColumn("Users", "locked_until", {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: null,
      });
    }

    await queryInterface.changeColumn("Users", "courier_status", {
      type: Sequelize.ENUM("offline", "available", "on_delivery"),
      allowNull: true,
      defaultValue: null,
    });

    // 2. Shippings table parity (AD-K03, AD-A03)
    const shipDesc = await queryInterface.describeTable("Shippings");

    if (!shipDesc.proof_photo) {
      await queryInterface.addColumn("Shippings", "proof_photo", {
        type: Sequelize.STRING,
        allowNull: true,
        defaultValue: null,
      });
    }
    if (!shipDesc.recipient_received_by) {
      await queryInterface.addColumn("Shippings", "recipient_received_by", {
        type: Sequelize.STRING(120),
        allowNull: true,
        defaultValue: null,
      });
    }
    if (!shipDesc.failure_reason) {
      await queryInterface.addColumn("Shippings", "failure_reason", {
        type: Sequelize.TEXT,
        allowNull: true,
        defaultValue: null,
      });
    }
    if (!shipDesc.return_confirmed_at) {
      await queryInterface.addColumn("Shippings", "return_confirmed_at", {
        type: Sequelize.DATE,
        allowNull: true,
        defaultValue: null,
      });
    }
    if (!shipDesc.return_confirmed_by) {
      await queryInterface.addColumn("Shippings", "return_confirmed_by", {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: null,
      });
    }
    if (!shipDesc.cod_remitted) {
      await queryInterface.addColumn("Shippings", "cod_remitted", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
  },

  async down(queryInterface) {
    const shipDesc = await queryInterface.describeTable("Shippings");
    for (const col of [
      "cod_remitted",
      "return_confirmed_by",
      "return_confirmed_at",
      "failure_reason",
      "recipient_received_by",
      "proof_photo",
    ]) {
      if (shipDesc[col]) {
        await queryInterface.removeColumn("Shippings", col);
      }
    }

    const usersDesc = await queryInterface.describeTable("Users");
    for (const col of [
      "locked_until",
      "failed_login_attempts",
      "license_plate",
      "cod_blocked",
      "is_active",
    ]) {
      if (usersDesc[col]) {
        await queryInterface.removeColumn("Users", col);
      }
    }
  },
};
