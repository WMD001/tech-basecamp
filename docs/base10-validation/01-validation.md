---
title: 根据地十：Spring 校验 / 数据绑定
sidebar_position: 1
---

# 根据地十：Spring 校验 / 数据绑定

> 参数解析之后、进 Controller 方法之前，用 `@Valid`/`@Validated` 触发校验，把不合格参数挡在方法门外。

## 一句话概括

参数解析完、还没进方法之前，Spring 用 `@Valid`/`@Validated` 触发一轮校验，失败就抛异常，不让脏数据流进业务逻辑。

和根据地四（MVC）是上下游：MVC 负责「解析参数」，校验负责「参数合不合格」。

---

## 核心三层（先厘清概念）

```
@NotNull 等注解   →  声明规则（标签）
@Valid / @Validated → 触发开关（门把手，@Validated 更强）
Validator（Hibernate Validator）→ 真正执行校验（锁芯）
```

- `@NotNull` 等注解**本身不做任何事**，只是声明约束。
- 光有 `@NotNull` 不生效，必须配合 `@Valid`/`@Validated` 触发。
- 真正干活的是 Validator，它扫描注解并执行校验。

---

## 问题一：@Valid 和 @Validated 的区别

| | `@Valid` | `@Validated` |
|---|---|---|
| 来源 | Java 官方规范（JSR-303） | Spring 自己加的 |
| 分组校验 | ❌ 不支持 | ✅ 支持 |
| 方法级校验（类上） | ❌ 不能用在类上 | ✅ 可用在类上 |
| 嵌套校验 | ✅ 标在嵌套字段上 | 也能触发 |

**判断标准**：

- 基本校验 / 嵌套递归 → `@Valid`（标在嵌套字段上）
- 需要**分组校验**或**方法级参数校验** → 必须 `@Validated`

> 两者是「两个并列的触发开关」，不是「一个处理另一个」。真正干活的是背后的 Validator。

### 踩坑记录（我当时的纠正）

学习时我一度理解成「@Valid 是 Java 提供的标记注解，@Validated 是 @Valid 的增强型，**并且对 @Valid 进行了处理**」。

**纠正**：后半句"对 @Valid 进行了处理"不准确。`@Validated` 是 Spring **另外定义的一个独立注解**，可单独使用，不依赖 `@Valid`。真正"处理校验"的是 **Spring MVC 的参数解析器 + Validator**，它们看到参数上标了 `@Valid` 或 `@Validated` 任一，就去调 Validator 执行校验。

**类比**：`@Valid` 和 `@Validated` 是两个「门把手」（触发开关），都能打开"校验"这扇门；`@Validated` 功能更多（能选分组、能装在类上）。但它们都不是「锁芯」——真正校验的锁芯是 Validator，`@NotNull` 等是贴在门上的「规则标签」。

### 校验失败抛什么异常（注意区分）

| 参数来源 | 异常 |
|---------|------|
| `@RequestBody`（JSON） | `MethodArgumentNotValidException` |
| 表单 / 查询参数（@ModelAttribute） | `BindException` |

> 只捕获 `BindException` 兜不住 JSON 场景，建议两个都捕获。

---

## 问题二：@NotNull / @NotEmpty / @NotBlank 三兄弟

层层递进，校验字符串有效性：

| 注解 | null | 空字符串 "" | 只有空格 "   " | 适用类型 |
|------|-----|-----------|--------------|---------|
| `@NotNull` | ❌ | ✅ | ✅ | 任意类型 |
| `@NotEmpty` | ❌ | ❌ | ✅ | 字符串/集合/数组/Map |
| `@NotBlank` | ❌ | ❌ | ❌ | **仅字符串** |

**陷阱**：`@NotBlank` 只能用于字符串，用在 Integer/Long 上等于没校验（数字被当非空字符串，永远通过）。

> 💡 **自己悟出的**：`@NotBlank` 不能用于数字类型，本质是因为它校验的是「字符串内容」（trim 后看长度）。数字 123 会被转成 "123"，非空，所以永远通过。这个「校验的是字符串内容」的本质，是我自己推出来的，比背结论记得牢。

---

## 问题三：嵌套校验 + 分组校验

### 嵌套校验（经典坑）

只在 Controller 参数标 `@Valid` **不够**，嵌套对象字段上**必须再标 `@Valid`** 才会递归校验：

```java
public class OrderDTO {
    @Valid   // 关键：必须再标一次
    private UserDTO user;
    @Valid
    private AddressDTO address;
}
```

> 原理：类字段的校验注解只校验「对象值」，不自动校验内部每个字段。要递归，必须显式标 `@Valid`。

### 分组校验（四步）

1. 定义空标记接口：`interface Create {}`、`interface Update {}`
2. 字段注解标 `groups`：`@NotNull(groups = Create.class)`
3. Controller 参数指定组：`@Validated(Create.class) OrderDTO order`
4. 不同接口传不同组 → 同一套参数类、不同校验规则

### 为什么空接口能区分分组？

**分组接口的本质是「类型充当标签」。**

- 接口 = 一个类型，`Create.class` 是唯一、可比较的 Class 对象。
- 校验器比对「字段的 groups」和「Controller 传的组」是不是同一个 Class 对象，是就校验、不是就跳过。
- 空接口不需要方法，它借用 Java 类型系统的「唯一性」当标签 → 所以叫「标记接口」。

---

## 核心收获

1. `@NotNull` 等只声明规则，`@Valid`/`@Validated` 触发，Validator 执行。
2. `@Valid` 标准基本校验 + 嵌套；`@Validated` 多分组 + 方法级。
3. 三兄弟层层递进：NotNull < NotEmpty < NotBlank（仅字符串）。
4. 嵌套校验要在嵌套字段上再标 `@Valid`。
5. 分组校验 = 空接口作标记，借 Class 唯一性区分规则归属。
