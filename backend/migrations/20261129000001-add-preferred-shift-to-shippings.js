"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const desc = await queryInterface.describeTable("Shippings");
    if (!desc.preferred_shift) {
      await queryInterface.addColumn("Shippings", "preferred_shift", {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: null,
      });
    }
  },

  async down(queryInterface) {
    const desc = await queryInterface.describeTable("Shippings");
    if (desc.preferred_shift) {
      await queryInterface.removeColumn("Shippings", "preferred_shift");
    }
  },
};
