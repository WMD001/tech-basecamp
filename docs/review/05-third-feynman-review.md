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
5. **数据返回**：resultType/resultMap 反射映射 → 事务提交 → 缓存回填 → HttpMessageConverter 转格式返回

## 最核心的收获：代理套娃

**缓存代理在外层，事务代理在内层。**

```
调用链：Controller → 缓存代理 → 事务代理 → 目标对象
返回链：目标对象 → 事务(提交/回滚) → 缓存(回填) → Controller
```

- `@Cacheable` 方法和 `@Transactional` 方法，靠的是**两个不同的代理对象**。
- 缓存方法内部调事务方法，必须走容器里的事务代理（注入的 bean），不能用 `this`，否则事务失效。
- 因为缓存代理在外层，所以**缓存回填通常先于事务提交**——这是"缓存一致性"问题的根源。

## 本次复盘的修正点

1. 标准叫法：`HandlerMapping` / `HandlerAdapter`（不是 "MappingHandler" / "ArgumentHandler"）
2. 拼写：`resultType` / `resultMap`（是 result，不是 request）
3. **顺序**：缓存回填发生在事务提交**之前**（外层代理先完成），不是之后——这会导致"事务回滚但缓存已写入脏数据"的隐患

## 一句话闭环

七块地串起来后，元概念是同一个：**"接口 + 多实现"的抽象思想**——`CacheManager`、`PlatformTransactionManager`、`DataSource` 都是上层认接口、下层随便换。而所有"注解增强"（缓存、事务、AOP）靠的都是同一台机器：**代理拦截**。
