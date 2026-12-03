"use strict";

const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class Shipping extends Model {
    static associate(models) {
      this.belongsTo(models.Order, {
        foreignKey: "order_id",
      });

      this.belongsTo(models.User, {
        foreignKey: "admin_id",
        as: "admin",
      });

      this.belongsTo(models.DeliveryBatch, {
        foreignKey: "delivery_batch_id",
        as: "deliveryBatch",
      });
    }
  }

  Shipping.init(
    {
      order_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
      },
      admin_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      delivery_batch_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      delivery_date: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
      preferred_shift: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      distance: {
        type: DataTypes.FLOAT,
        allowNull: false,
        defaultValue: 0,
      },
      route_order: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },
      shipping_address: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      longitude: {
        type: DataTypes.DOUBLE,
        allowNull: false,
      },
      latitude: {
        type: DataTypes.DOUBLE,
        allowNull: false,
      },
      shipping_status: {
        type: DataTypes.ENUM(
          "pending",
          "assigned",
          "shipping",
          "delivered",
          "failed"
        ),
        allowNull: false,
        defaultValue: "pending",
      },
      shipped_at: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      delivered_at: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      proof_photo: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      recipient_received_by: {
        type: DataTypes.STRING(120),
        allowNull: true,
      },
      failure_reason: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      return_confirmed_at: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      return_confirmed_by: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      cod_remitted: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
    },
    {
      sequelize,
      modelName: "Shipping",
      tableName: "Shippings",
      timestamps: true,
    }
  );

  return Shipping;
};
