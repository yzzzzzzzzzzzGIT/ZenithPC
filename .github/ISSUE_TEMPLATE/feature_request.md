
name: 功能建议
description: 希望 ZenithPC 增加或改进某个功能
title: "[Feature] "
labels: ["enhancement"]
body:
  - type: markdown
    attributes:
      value: |
        有想法就说，但请先搜索一下有没有人提过。

  - type: textarea
    id: problem
    attributes:
      label: 你遇到什么问题
      description: 描述痛点，而不是直接给方案
      placeholder: 每次换整合包都要手动……
    validations:
      required: true

  - type: textarea
    id: solution
    attributes:
      label: 你希望怎么解决
      placeholder: 希望能一键……
    validations:
      required: true

  - type: textarea
    id: alternatives
    attributes:
      label: 其他考虑过的方案

  - type: checkboxes
    id: checks
    attributes:
      label: 确认
      options:
        - label: 我已经搜索过已有 issue，没有重复
          required: true
