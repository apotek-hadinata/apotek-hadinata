"use strict";

const { buildOrderCode } = require("../utils/orderCode");

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const desc = await queryInterface.describeTable("Orders");
    if (!desc.order_code) {
      await queryInterface.addColumn("Orders", "order_code", {
        type: Sequelize.STRING(32),
        allowNull: true,
        unique: true,
      });
    }

    const [rows] = await queryInterface.sequelize.query(
      "SELECT id, createdAt FROM Orders WHERE order_code IS NULL OR order_code = ''"
    );

    for (const row of rows) {
      const code = buildOrderCode(row.id, row.createdAt);
      await queryInterface.sequelize.query(
        "UPDATE Orders SET order_code = :code WHERE id = :id",
        { replacements: { code, id: row.id } }
      );
    }
  },

  async down(queryInterface) {
    const desc = await queryInterface.describeTable("Orders");
    if (desc.order_code) {
      await queryInterface.removeColumn("Orders", "order_code");
    }
  },
};
