---
sidebar_position: 1
title: 根据地七：Spring 缓存抽象
---

## 状态

🟢 已闭环（四问全部拿下）

## 这块根据地是什么

Spring 缓存抽象（Spring Cache Abstraction）—— `@Cacheable` 这一行注解背后到底发生了什么：缓存怎么被拦截、key 怎么生成、`CacheManager`/`Cache` 是什么关系、读/写/删三个注解怎么分工。

核心：缓存注解 + AOP 织入 + `CacheManager`（接口+多实现）。

## 为什么选它作第七块根据地

1. 是 AOP（根据地三）的又一经典应用，和 `@Transactional` 是同一套套路：注解 → 切面 → 代理拦截。
2. 能串起前面埋的伏笔：事务管理器（根据地五）的"接口+多实现"抽象，和 MyBatis 二级缓存（根据地六）的 `Cache` 接口，是同一个设计思想的两次应用。
3. 贴近实战——业务里最常用的缓存注解，学会了立刻能用。

## 一句话闭环

`@Cacheable` 靠 AOP 代理拦截：`CacheInterceptor` 查缓存，命中就跳过方法，未命中才执行并回填；key 默认是参数（可 SpEL 自定义）；`CacheManager` 是"文件夹"，`Cache` 是"盒子"，`"users"` 是盒子标签；读用 `@Cacheable`、写用 `@CachePut`、删用 `@CacheEvict`。

---

## 问题一：@Cacheable 是怎么生效的

### 核心机制

`@Cacheable` 和 `@Transactional` 背后是**同一套基础设施**：注解 → 切面 → 代理对象拦截。切面类不同（`CacheInterceptor` vs `TransactionInterceptor`），但"拦住这次调用"是同一台机器干的。

### 关键时机辨析

- **容器初始化时**：Spring 发现方法上有 `@Cacheable`，给它套上代理对象，把"以后这个方法的调用要先过缓存切面"这件事**定下来**。
- **运行时每次调用时**：才真正发生"查缓存 / 回填缓存"。

> 准确说法：初始化时**准备代理**，调用时**执行缓存逻辑**。这和 `@Transactional` 一样——初始化套代理，调用时才开事务。

### 缓存切面的核心逻辑

1. 根据 key 查缓存
2. 命中 → 直接返回，方法体**不执行**
3. 未命中 → 执行方法 → 返回值塞进缓存 → 返回

### AOP 共有的限制（直接复用根据地三的家底）

- 方法需 `public`
- 类不能是 `final`（否则 CGLIB 无法代理）
- 类需是 Spring Bean
- `this` 调用内部方法 → 绕过代理 → 缓存失效

---

## 问题二：key 到底怎么生成

### 默认 key

**默认 key = 所有参数，不看方法签名。**

- 单个参数：就是这个参数本身（`null` 时用 `SimpleKey.EMPTY` 兜底）
- 多个参数：包成 `SimpleKey` 对象，靠 `equals`/`hashCode` 判断相等

### 默认 key 的隐患

因为默认只看参数、不看方法，不同方法参数相同时缓存会撞车；复杂对象当 key 时 `hashCode` 可能不稳定。所以官方强烈建议用 SpEL 自定义 key。

### SpEL 引用参数

| 写法 | 含义 |
|------|------|
| `#参数名` | 直接用形参名，如 `#id` |
| `#p0` / `#p1` | 第 0 / 1 个参数 |
| `#a0` / `#a1` | 同上（argument） |
| `#root.method` / `#root.target` | 当前方法 / 目标对象 |

### 陷阱：`#id` 报错找不到变量

Java 编译后默认丢掉形参名，除非用 `-parameters` 编译参数保留。没开的话 Spring 拿不到 `id` 名字，就报 `EL1008E` 之类的错。

**避坑**：用 `#p0`/`#a0` 按位置引用，永远不出错（这也是老代码里 `#p0` 常见的原因）。

---

## 问题三：CacheManager 和 Cache 是什么关系

### 分层关系

- `CacheManager`：管"行为"，**通常 1 个**（默认全局一个）。
- `Cache`：管"内容"，**多个**，每个 cache 名对应一个实例。

**类比**：`CacheManager` 是文件夹，`Cache` 是里面的小盒子，`"users"` 是小盒子上的标签。放数据前先找文件夹（Manager），再找贴 `users` 标签的盒子（Cache）。

### `"users"` 落到哪

`@Cacheable("users")` 里的字符串，最终是"从 `CacheManager` 里取一个名叫 `users` 的 `Cache` 实例"。

### 为什么要这层抽象

`CacheManager` 之于缓存，就像 `PlatformTransactionManager` 之于事务、`DataSource` 之于 MyBatis——上层只认接口，下层随意替换。换实现只改依赖 + 配置，**业务代码和注解一个字符都不用改**。

### 内置实现

| 实现类 | 底层存储 | 说明 |
|--------|---------|------|
| `ConcurrentMapCacheManager` | `ConcurrentHashMap` | 默认，最轻量 |
| `CaffeineCacheManager` | Caffeine | 高性能本地缓存 |
| `EhCacheCacheManager` | EhCache | 老牌本地缓存 |
| `RedisCacheManager` | Redis | 需 `spring-boot-starter-data-redis` |
| `SimpleCacheManager` | 手动指定 | 测试/演示用 |

> 换 Redis 不只改 yml，还要引入依赖，Spring Boot 自动装配发现 classpath 有 Redis，就自动替换默认的 `ConcurrentMapCacheManager`。

---

## 问题四：三个注解怎么分

### 语义对比

| 注解 | 是否查缓存 | 方法是否一定执行 | 是否写缓存 | beforeInvocation |
|------|-----------|-----------------|-----------|-----------------|
| `@Cacheable` | 查 | 命中就**跳过** | 未命中才写 | 无 |
| `@CachePut` | **不查** | **一定执行** | **无条件写** | 无 |
| `@CacheEvict` | 不查 | 执行 | 清缓存 | **有** |

### 各自一句话

- `@Cacheable`：管**读**——"有缓存就别执行了"。
- `@CachePut`：管**写**——"执行完别忘了更新缓存"（覆盖写）。
- `@CacheEvict`：管**删**——"数据变了，把缓存清掉"。

### `@CacheEvict` 的两个属性

- `allEntries = true`：清**整个 cache**（默认 false，只清当前 key 一条）。适合全量刷新。
- `beforeInvocation = true`：方法**执行前**就清（默认 false，方法成功后才清）。

> 陷阱：`beforeInvocation = true` 时，若方法后面抛异常、数据没改成功，缓存也被误清了，可能造成"旧缓存清掉、新缓存没写入"的真空期。

### 踩坑记录（我当时的纠正）

学习时我一度把 `beforeInvocation` 安到了 `@CachePut` 身上，以为"`@CachePut` 靠 `beforeInvocation` 判断是否先清缓存"。

**纠正**：`beforeInvocation` 是 `@CacheEvict` 的属性，`@CachePut` 根本没有"清缓存"这回事——它纯粹是"执行方法 → 覆盖写缓存"。三个注解的关键词要记牢：

| 注解 | 关键词 | 有无 beforeInvocation |
|------|--------|---------------------|
| `@Cacheable` | 读缓存，命中就跳过方法 | 无 |
| `@CachePut` | 执行方法，结果写回（覆盖） | 无 |
| `@CacheEvict` | 清缓存（方法前 or 后） | **有** |

> 这个纠正背后是我自己悟出的一个洞察：`beforeInvocation = true` 的风险本质是"清早了、写晚了"造成的**缓存与数据库的真空期**——这其实是"缓存一致性"问题的入口（后来成了根据地八）。

### 组合使用的规则

- **`@Cacheable` + `@CachePut` 不能共存**：语义矛盾——一个"命中就跳过方法"，一个"永远执行+写缓存"，目标相反。
- **`@Caching`** 可打包**同方向**的多个操作（尤其多个 `@CacheEvict`），如同时清单条缓存 + 清整个列表缓存。
- **最佳实践**：不同方法各司其职，构成缓存闭环——

```java
@Cacheable(cacheNames = "users", key = "#id")          // 读
public User getUser(Long id) { ... }

@CachePut(cacheNames = "users", key = "#user.id")      // 写
public User updateUser(User user) { ... }

@CacheEvict(cacheNames = "users", key = "#id")         // 删
public void deleteUser(Long id) { ... }
```
