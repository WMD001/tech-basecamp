---
sidebar_position: 5
title: 费曼总复盘（第三次）
---

## 什么是这次复盘

把七块根据地（自动装配 / Bean 生命周期 / AOP / Spring MVC / Spring 事务 / MyBatis / Spring 缓存抽象）串成一条线，检验是否连成一张网。主线：从浏览器请求 `GET /users/1` → 带 `@Cacheable` 的 Service（内部调带 `@Transactional` 的、用 MyBatis 查库的方法）→ 数据返回，一路上各组件依次干了什么。

## 主线调用链

1. **请求进入**：Servlet → Filter → DispatcherServlet → HandlerMapping（找方法）→ HandlerAdapter（内部用 ArgumentResolver 解析参数）
2. **缓存拦截**：`CacheInterceptor` 查缓存，命中直接返回（方法不执行），未命中才执行并回填
3. **事务开启**：`TransactionInterceptor` 关掉自动提交，执行后再提交/回滚
4. **MyBatis 查库**：Mapper 代理执行 SQL，与事务共用一个 DataSource/Connection，一级缓存（SqlSession 级）复用
5. **数据返回**：resultType/resultMap 反射映射 → 事务提交 → 缓存回填 → HttpMessageConverter 转格式返回（本例：`@Cacheable` 在外层方法、`@Transactional` 在内层方法）

## 最核心的收获：代理套娃

**谁包着谁，取决于注解分别打在哪个方法上；谁包着谁，决定了谁先收尾。**

```
调用链：Controller → 缓存代理 → 事务代理 → 目标对象
返回链：目标对象 → 事务(提交/回滚) → 缓存(回填) → Controller
```

- `@Cacheable` 方法和 `@Transactional` 方法，靠的是**两个不同的代理对象**。
- 缓存方法内部调事务方法，必须走容器里的事务代理（注入的 bean），不能用 `this`，否则事务失效。

### 顺序取决于代理嵌套（精确版）

没有固定的"谁先谁后"，只有固定的"谁包着谁"。外层代理后进先出：外层先拦截，但最后收尾。

**情况 A：注解分层**（`@Cacheable` 在外层方法，`@Transactional` 在内层方法）

```java
@Cacheable("users")                        // 外层
public User getUser(Long id) {
    return txService.queryUser(id);        // 内层方法带 @Transactional
}
```

- 顺序：缓存代理查缓存未命中 → 进内层**开事务 → 查库 → 提交事务**（内层方法先整体跑完）→ 回到外层**回填缓存**。
- **结论：事务提交在前，缓存回填在后。**

**情况 B：注解同层**（`@Cacheable` 和 `@Transactional` 打在同一个方法上）

```java
@Cacheable("users")
@Transactional
public User getUser(Long id) {
    return userMapper.selectById(id);
}
```

- 顺序：目标方法返回后，缓存切面（外层）和事务切面（内层）都要收尾；默认缓存切面在外层，所以**回填先于提交**。
- **结论：缓存回填在前，事务提交在后。**

### 真正要警惕的（与谁先谁后无关）

只要"缓存写入"和"事务提交"不是同一个原子动作，就存在**缓存和数据库短暂不一致的窗口**：

- 情况 A：事务提交后、缓存回填前，若回填失败，缓存是旧数据 → 读到脏数据。
- 情况 B：缓存回填后、事务提交前，若事务回滚，缓存是"将要回滚的脏数据" → 读到脏数据。

**无论哪种顺序，只要跨了缓存和事务两个组件，就有窗口期**——这才是"缓存一致性"问题的真正入口。

## 本次复盘的修正点

1. 标准叫法：`HandlerMapping` / `HandlerAdapter`（不是 "MappingHandler" / "ArgumentHandler"）
2. 拼写：`resultType` / `resultMap`（是 result，不是 request）
3. **顺序**：不是固定"缓存回填先于事务提交"，而是**取决于代理嵌套关系**——注解分层（情况 A）事务先提交，注解同层（情况 B）缓存先回填。之前"回填先于提交"的说法是套用了情况 B，过度简化了。

## 一句话闭环

七块地串起来后，元概念是同一个：**"接口 + 多实现"的抽象思想**——`CacheManager`、`PlatformTransactionManager`、`DataSource` 都是上层认接口、下层随便换。而所有"注解增强"（缓存、事务、AOP）靠的都是同一台机器：**代理拦截**。
