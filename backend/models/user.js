"use strict";

const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class User extends Model {
    static associate(models) {
      this.hasMany(models.Order, {
        foreignKey: "user_id",
        as: "customer_orders",
      });

      this.hasMany(models.Order, {
        foreignKey: "admin_id",
        as: "handled_orders",
      });

      this.hasMany(models.Shipping, {
        foreignKey: "admin_id",
        as: "deliveries",
      });

      this.hasOne(models.ChatRoom, {
        foreignKey: "user_id",
      });

      this.hasMany(models.ChatMessage, {
        foreignKey: "sender_id",
      });

      this.hasMany(models.Notification, {
        foreignKey: "user_id",
      });

      this.hasMany(models.CustomerAddress, {
        foreignKey: "user_id",
        as: "addresses",
      });

      this.hasMany(models.ActivityLog, {
        foreignKey: "admin_id",
        as: "activity_logs",
      });

      this.hasMany(models.PasswordResetToken, {
        foreignKey: "user_id",
        as: "reset_tokens",
      });
    }
  }

  User.init(
    {
      name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      email: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
      },
      phone: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      password: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      role: {
        type: DataTypes.ENUM("admin", "user", "kurir"),
        allowNull: false,
        defaultValue: "user",
      },
      courier_status: {
        type: DataTypes.ENUM("offline", "available", "on_delivery"),
        allowNull: true,
        defaultValue: null,
      },
      is_active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      cod_blocked: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      license_plate: {
        type: DataTypes.STRING(30),
        allowNull: true,
      },
      failed_login_attempts: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      locked_until: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      address: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "User",
      timestamps: true,
    }
  );

  return User;
};
