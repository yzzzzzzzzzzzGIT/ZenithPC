
name: Bug 报告
description: 启动器出问题了，报告给我们
title: "[Bug] "
labels: ["bug"]
body:
  - type: markdown
    attributes:
      value: |
        感谢反馈！提交前请先搜索一下已有 issue，避免重复。

  - type: textarea
    id: what-happened
    attributes:
      label: 问题描述
      description: 发生了什么？你期望发生什么？
      placeholder: 点击「启动游戏」后闪退，日志显示……
    validations:
      required: true

  - type: textarea
    id: steps
    attributes:
      label: 复现步骤
      placeholder: |
        1. 打开启动器
        2. 选择版本 1.20.1
        3. 点击启动
        4. 看到报错
    validations:
      required: true

  - type: input
    id: version
    attributes:
      label: 启动器版本
      placeholder: 1.1.0
    validations:
      required: true

  - type: input
    id: mc-version
    attributes:
      label: 游戏版本 / 加载器
      placeholder: 1.20.1 + Fabric 0.15.11

  - type: dropdown
    id: os
    attributes:
      label: 操作系统
      options:
        - Windows 11
        - Windows 10
        - Linux
        - macOS
        - 其他
    validations:
      required: true

  - type: textarea
    id: logs
    attributes:
      label: 日志 / 截图
      description: 请贴出 `logs/` 下的日志或崩溃报告，截图可直接拖进来
      render: shell

  - type: checkboxes
    id: checks
    attributes:
      label: 确认
      options:
        - label: 我已经搜索过已有 issue，没有重复
          required: true
        - label: 我使用的是最新版本
          required: true
