---
title: 根据地十一：自定义 Starter
sidebar_position: 1
---

# 根据地十一：自定义 Starter

> 把自动装配「产品化」——把硬编码在业务项目里的自动配置，抽象成「别人 pom 一引就能用」的独立模块。

## 一句话概括

Starter 的本质是**把「自动装配」这件事打包成可复用的 jar**：业务方在 `pom.xml` 引一个依赖，Spring Boot 启动时通过 SPI 机制发现你的自动配置类，自动装配 Bean、注入配置，做到「零配置、开箱即用」。

和根据地一（自动装配）是上下游：根据地一讲的是「Spring Boot 怎么自动装配」，根据地十一讲的是「你自己怎么定义一个能被别人自动装配的模块」。

---

## 核心四件套（先厘清概念）

一个标准的 Starter 由四个部件协作：

```
1. 自动配置类（@Configuration / @AutoConfiguration）  → 定义要装配哪些 Bean
2. 配置属性类（@ConfigurationProperties）            → 承接 yml 里的参数
3. SPI 声明文件（spring.factories / *.imports）      → 让 Spring 发现你的配置类
4. 条件注解（@ConditionalOnXxx）                    → 决定「装不装、谁优先」
```

缺任何一个，Starter 都「不完整」。

---

## 问题一：Starter 的基本结构与发现机制

### 1. 为什么拆 `xxx-starter` 和 `xxx-autoconfigure` 两个模块？

| 模块 | 职责 | 通俗说 |
|---|---|---|
| `xxx-autoconfigure` | **真正干活**：装 `@Configuration`、`@AutoConfiguration` 类、配置属性类 | 引擎 |
| `xxx-starter` | **门面**：往往只放一个 `pom`，依赖 autoconfigure 模块（有的还引入必要的第三方依赖） | 车钥匙 |

**为什么拆开？**

- 让想**手动控制装配**的人可以只引 `xxx-autoconfigure`，自己用 `@Import` 精确装配，不被 Starter 的「一键生效」绑架。
- Starter 模块还承担「传递依赖」职责：把「要这个功能必须有的第三方库」一并带进来（比如 `redis-starter` 带 spring-data-redis）。

> 一句话：**autoconfigure 管「怎么配」，starter 管「一键引入」**。

### 2. 自动配置类怎么被 Spring 发现？（版本陷阱）

本质上都是 **SPI 发现机制**——Spring Boot 启动时去约定的位置找「声明文件」，读出全限定类名，再加载这些配置类。但**载体随版本变化**：

| 版本 | 声明文件位置 | 格式 |
|---|---|---|
| Spring Boot **2.7 之前** | `META-INF/spring.factories` | key-value，`EnableAutoConfiguration` 键 + 逗号分隔类名 |
| Spring Boot **2.7 及以后** | `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports` | 纯文本，每行一个全限定类名 |

> ⚠️ **踩坑提醒**：2.7 之后 `spring.factories` 里的 `EnableAutoConfiguration` 键**已废弃**。老教程满天飞，照抄会导致配置类不被发现（这正是你在 Exception-Collector 里踩过的 `FileNotFoundException` 那类坑的根源之一）。

### 3. `@EnableConfigurationProperties` 如何让 yml 参数流进配置类？

链路分三段：

```
yml 里写 my.starter.port=9090
        ↓ ① @ConfigurationProperties(prefix="my.starter") 声明前缀
        ↓ ② 宽松绑定（relaxed binding）把 my.starter.* 注入字段
属性类 MyStarterProperties { port = 9090 }
        ↓ ③ @EnableConfigurationProperties(MyStarterProperties.class) 把属性类注册成 Bean
自动配置类里 @Autowired 注入这个 Bean，拿到配置
```

- ① 是「声明前缀」，② 是「实际绑定」，③ 是「把属性类变成容器里的 Bean 供注入」。

### 4. `@ConditionalOnClass` / `@ConditionalOnMissingBean` 的作用

| 条件注解 | 生效条件 | 解决什么问题 |
|---|---|---|
| `@ConditionalOnClass` | 类路径上**有**某个类才装配 | 避免引了 Starter 但没引依赖 → `ClassNotFoundException` |
| `@ConditionalOnMissingBean` | 容器里**没有**同名 Bean 才装配 | 让用户能「覆盖」默认实现（用户自己定义的 Bean 优先） |

- 「按需动态加载」：`@ConditionalOnClass(RedisTemplate.class)` → 只有真引入 redis 才装配，没引入就静默跳过。
- 「优先级 / 覆盖」：`@ConditionalOnMissingBean` → 默认实现「让位」，用户自定义 Bean 赢。
- 协同顺序：`@AutoConfigureAfter` / `@AutoConfigureBefore` 控制多个 Starter 的装配先后（比如你的 Starter 要「after」redis 的装配）。

> **高光推导**：Starter 整套设计 = 把根据地一学的「`@EnableAutoConfiguration` + SPI」**产品化**。区别在于：根据地一你站在「使用者」角度看 Spring 怎么自动装配；根据地十一你站到「造轮子者」的角度，把同一套机制封装成别人能直接引用的 jar。

---

## 问题二：`@ConfigurationProperties` 配置类的设计细节

### 1. 为什么用「字段默认值」而不是靠 Spring 注入默认值？

```java
@ConfigurationProperties(prefix = "my.starter")
public class MyStarterProperties {
    private Integer port = 8080;      // ← 默认值写在字段初始化这一层
    private boolean enabled = true;
}
```

**本质**：默认值写在**属性类字段初始化**这一层，能保证「即使用户什么都不配，这个 Starter 也能以一个**可用状态**启动」——无感接入、不报错。

如果默认值靠 `@Value("${my.starter.port:8080}")` 或依赖 yml 一定提供，一旦用户漏配就会启动失败或拿到 null。字段默认值是「最稳的兜底层」。

> 💡 **你自己悟出的**：默认值是为了「更好的无感接入，避免引入依赖后没配置就报错」——完全正确，这就是 Starter 的「零配置友好」核心。

### 2. 一键开关 + 嵌套集合怎么定义？

```java
@ConfigurationProperties(prefix = "my.starter")
public class MyStarterProperties {
    private boolean enabled = true;           // 一键开关
    private List<Item> list = new ArrayList<>(); // 嵌套集合
    // getter/setter...

    public static class Item {
        private String name;
        private int value;
    }
}
```

- **一键关闭**：`enabled` 字段配合 **`@ConditionalOnProperty`**（条件注解，不是 `@ConditionalOnClass`）：
  ```java
  @Configuration
  @ConditionalOnProperty(prefix = "my.starter", name = "enabled", havingValue = "true", matchIfMissing = true)
  public class MyStarterAutoConfiguration { ... }
  ```
  - `havingValue="true"` → 值等于 true 才装配；`matchIfMissing=true` → 用户没配这个键时**默认视为 true**（继续无感接入）。
- **嵌套集合**：属性类里放 `List<Item>`，`Item` 用**静态内部类**，yml 里写：
  ```yaml
  my:
    starter:
      list:
        - name: a
          value: 1
        - name: b
          value: 2
  ```
  宽松绑定会递归把 `list[0].name` 塞进 `Item.name`。

### 3. 构造器绑定 vs setter 绑定（推荐哪个）

| | setter 绑定（传统） | 构造器绑定（`@ConstructorBinding`） |
|---|---|---|
| 写法 | 空构造 + getter/setter | `@ConfigurationProperties` + 全参构造，**不可变**（`final` 字段） |
| 可不可变 | 可变，运行期可被改 | 不可变，配置一旦加载就定死 |
| 推荐 | 旧写法 | ✅ **Spring 官方推荐** |

```java
@ConfigurationProperties(prefix = "my.starter")
@ConstructorBinding   // ← 关键注解
public class MyStarterProperties {
    private final Integer port;
    private final boolean enabled;

    public MyStarterProperties(Integer port, boolean enabled) {
        this.port = port == null ? 8080 : port;  // 构造器里设默认值
        this.enabled = enabled;
    }
}
```

- 优点：配置对象**不可变**，不会被运行时误改；配合 `@DefaultValue` 注解可更优雅地给构造器参数设默认值。
- 注意：`@ConstructorBinding` 不能和 `@Component`（setter 绑定那套）混用。

### 4. `@Component` vs `@EnableConfigurationProperties` 注册（本质区别）

| 注册方式 | 原理 | 适用 |
|---|---|---|
| `@Component` 标在属性类上 | 靠**组件扫描**（`@ComponentScan`）扫到才注册 | 你的类必须落在「被扫描的包」下 |
| `@EnableConfigurationProperties(Xxx.class)` | **显式注册**，不依赖扫描 | ✅ **Starter 推荐** |

**本质区别**：`@Component` 依赖「扫描路径」——但使用方的项目**不一定扫描你 Starter 的包**，扫描不到就注册不了、配置失效。`@EnableConfigurationProperties` 是**点名注册**，跟扫描路径无关，稳。

> ⚠️ **为什么 Starter 更推荐后者**：Starter 的类在别人的 classpath 里，别人的 `@ComponentScan` 默认扫不到你的包。用显式注册才能保证「无论被谁引用都生效」。

---

---

## 问题三：原理深挖（源码链路 + 绑定规则 + 条件执行顺序）

### 1. SPI 加载源码链路（自动配置类是怎么被"发现"的）

Spring Boot 启动时，`AutoConfigurationImportSelector`（这是自动装配的核心，根据地一讲过）会：

```
① 读 META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports
        ↓ 得到所有全限定类名（一行一个）
② 用 SpringFactoriesLoader / ImportCandidates 加载
        ↓ 变成候选自动配置类列表
③ 逐个解析每个类上的 @ConditionalOnXxx 条件
        ↓ 不满足条件的被剔除（onCondition 返回不匹配）
④ 按 @AutoConfigureAfter/@AutoConfigureBefore 排序
        ↓ 得到最终装配顺序
⑤ 交给 ConfigurationClassParser 解析，@Bean 方法被注册成 BeanDefinition
```

**关键点**：这整条链路发生在 **Bean 实例化之前**，是「配置阶段」。所以条件注解判断的是「类路径有没有类」「容器里有没有某 BeanDefinition」，而不是「有没有某个实例」。

> 这也解释了为什么你的 `AutoConfiguration.imports` 里只写了一个类名，Spring 就能把整个 Starter 拉起来——它是「种子」，后续的 `@Bean`、嵌套 `@Configuration` 都从它开始递归解析。

### 2. 宽松绑定（relaxed binding）到底多"宽松"

`@ConfigurationProperties` 绑定时，`foo-bar`、`fooBar`、`FOO_BAR`、`foo.bar` 这几种写法**都能命中同一个字段**：

| yml 写法 | 命中字段 | 说明 |
|---|---|---|
| `my.starter.max-stats-size` | `maxStatsSize` | kebab-case（推荐） |
| `my.starter.maxStatsSize` | `maxStatsSize` | camelCase |
| `my.starter.MAX_STATS_SIZE` | `maxStatsSize` | 大写蛇形 |

但要注意：**类型是强校验的**。`maxStatsSize` 是 `int`，yml 写字符串 `"abc"` 会在启动时抛绑定异常，而不是静默跳过。这就是「宽松的是命名，不是类型」。

> 对比 `@Value`：`@Value("${my.starter.xxx}")` 是**精确匹配 + SpEL**，不支持宽松绑定，也没有类型安全（要到用时才炸）。所以 Starter 里**绝不用 `@Value` 做配置绑定**。

### 3. 配置元数据（IDE 提示是怎么来的）

`spring-configuration-metadata.json`（你项目里就有这个文件）是 **`spring-boot-configuration-processor`** 注解处理器在编译期自动生成的，作用：

- IDE（IDEA/VSCode）写 `my.starter.` 时**自动补全**字段、显示注释
- 校验时给提示（"这个 key 不存在"）

`spring-autoconfigure-metadata.properties` 是 **`spring-boot-autoconfigure-processor`** 生成的，作用：把条件注解**提前静态分析**出来，让 `AutoConfigurationImportSelector` 不用加载类、读字节码就能判断条件是否匹配，**加速启动**。

> 💡 这两个 processor 是「锦上添花但强烈推荐」的依赖。你的 Exception-Collector 两个都配了，属于规范做法。

### 4. 条件注解的执行顺序与优先级

多个条件注解同时挂在配置类上，是 **AND 关系**（全部满足才装配）：

```java
@Configuration
@ConditionalOnClass(RedisTemplate.class)          // ① 有 redis 类
@ConditionalOnProperty(name = "enabled", havingValue = "true") // ② enabled=true
@ConditionalOnMissingBean(RedisConnectionFactory.class)       // ③ 没自定义连接工厂
public class RedisAutoConfiguration { ... }
```

三层优先级语义：

- `@ConditionalOnClass` → 决定「**能不能**装」（依赖在不在）
- `@ConditionalOnProperty` → 决定「**想不想**装」（用户开关）
- `@ConditionalOnMissingBean` → 决定「**要不要让位**」（用户是否自定义覆盖）

配合 `@AutoConfigureAfter(RedisAutoConfiguration.class)` 这类顺序注解，决定「**在谁之后**装」。这四个维度共同决定了一个 Starter 最终「装不装、何时装、装哪个」。

> ⚠️ **踩坑**：条件注解的顺序**不影响执行顺序**，它们都是被并排扫描的。想控制「先后」要用 `@AutoConfigureAfter/Before`，别指望 `@ConditionalOnXxx` 的书写顺序。

---

## 实战：还原 Exception-Collector（真实案例拆解）

> 下面是你的 Exception-Collector 的真实结构（从 install 出的 jar 反推），用它当「成品案例」逐块对照上面学过的四件套。

### 1. 真实模块结构

```
exception-collector-spring-boot-starter/
├── pom.xml                          # 单模块，parent = spring-boot-starter-parent 3.5.13
├── src/main/java/top/wmd001/
│   ├── properties/ExceptionCollectorProperties.java   # 配置属性类
│   ├── config/ExceptionCollectorAutoConfiguration.java # 自动配置类
│   ├── collector/ExceptionStatsCollector.java          # 业务 Bean
│   ├── aspect/ExceptionLoggingAdvice.java              # AOP 切面（抓异常）
│   ├── endpoint/ExceptionStatsEndpoint.java            # Actuator 端点
│   └── model/ExceptionStats.java / ExceptionStatsDto.java
└── src/main/resources/META-INF/spring/
    └── org.springframework.boot.autoconfigure.AutoConfiguration.imports  # SPI 声明 ✅
```

### 2. 配置属性类（对照问题二）

```java
@ConfigurationProperties(prefix = "exception.collector")
public class ExceptionCollectorProperties {
    private boolean enabled = true;                       // 一键开关
    private List<String> includePackages = new ArrayList<>(); // 只统计这些包
    private List<String> excludePackages = new ArrayList<>(); // 排除这些包
    private boolean recordMessage = true;                 // 是否记录异常信息
    private int maxStatsSize = 1000;                      // 统计容量上限
    // getter/setter...
}
```

对照要点：

- ✅ `enabled` 字段默认 `true` → 零配置可用（问题二的第 1 点）
- ✅ `includePackages`/`excludePackages` 是 `List<String>` → 嵌套集合（问题二第 2 点）
- ✅ 字段默认值兜底 → 用户什么都不配也能启动
- ⚠️ 用的是 **setter 绑定**（有默认值 + setter），不是 `@ConstructorBinding`。功能没问题，但若追求不可变，可升级为构造器绑定（问题二第 3 点）

### 3. 自动配置类（对照问题一）

```java
@AutoConfiguration                                  // 2.7+ 替代 @Configuration
@EnableConfigurationProperties(ExceptionCollectorProperties.class)  // 显式注册属性类 ✅
@ConditionalOnProperty(prefix = "exception.collector",
                       name = "enabled", havingValue = "true", matchIfMissing = true)
public class ExceptionCollectorAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean                       // 用户可覆盖 ✅
    public ExceptionStatsCollector exceptionStatsCollector(ExceptionCollectorProperties props) {
        return new ExceptionStatsCollector(props);
    }

    @Bean
    @ConditionalOnMissingBean
    public ExceptionLoggingAdvice exceptionLoggingAdvice(
            ExceptionStatsCollector collector, ExceptionCollectorProperties props) {
        return new ExceptionLoggingAdvice(collector, props);
    }
}
```

对照要点：

- ✅ `@EnableConfigurationProperties` 显式注册 → 不依赖组件扫描（问题二第 4 点）
- ✅ `@ConditionalOnMissingBean` → 让使用方能覆盖默认 collector/advice
- ✅ `@ConditionalOnProperty` 一键开关（问题二第 2 点）
- ✅ 用 `@AutoConfiguration`（Boot 2.7+ 的新注解，本质仍是 `@Configuration`，但能参与自动配置排序）

### 4. SPI 声明（对照问题一的版本陷阱）

`META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports` 内容就一行：

```
top.wmd001.config.ExceptionCollectorAutoConfiguration
```

**✅ 这是正确姿势**：因为你的项目是 **Spring Boot 3.5.13**，必须用 `.imports` 文件，而不是老的 `spring.factories`。你之前踩的 `FileNotFoundException`（Maven install 后别人引用不到 AutoConfiguration 类），如果是照老教程写了 `spring.factories`，在 Boot 3.x 下就会失效——这正是那个坑的根因方向。

### 5. 元数据（加分项，已配齐）

你的 jar 里同时存在：

- `spring-configuration-metadata.json` → `spring-boot-configuration-processor` 生成，IDE 补全
- `spring-autoconfigure-metadata.properties` → `spring-boot-autoconfigure-processor` 生成，加速条件判断

两者都配了，说明你的 pom 里正确引入了这两个 processor，属于**规范做法**。

### 6. 可改进点（对照学完后的复盘）

1. **单模块 vs 双模块**：现在是单模块。如果将来想让别人「手动 `@Import` 精确装配、绕开你的默认开关」，可拆成 `exception-collector-starter`（门面）+ `exception-collector-autoconfigure`（引擎）双模块。
2. **构造器绑定**：`ExceptionCollectorProperties` 可升级为 `@ConstructorBinding` + `final` 字段，让配置不可变。
3. **Actuator Endpoint 的条件**：你的 `ActuatorEndpointConfiguration` 用了 `@ConditionalOnClass(Endpoint.class)`，这是对的——保证没引入 actuator 时不会炸。这个子配置也已经在 autoconfigure-metadata 里被正确标记了。

---

## 核心收获

1. Starter = 自动配置类 + 配置属性类 + SPI 声明 + 条件注解，四件套缺一不可。
2. 拆 `starter`（门面/一键引入）和 `autoconfigure`（引擎/实际装配）。
3. SPI 发现机制：2.7 前 `spring.factories`，2.7 后 `AutoConfiguration.imports`，别照抄老教程。
4. 配置链路：`@ConfigurationProperties(prefix)` 声明 → 宽松绑定注入 → `@EnableConfigurationProperties` 注册成 Bean。
5. 条件注解三件套：`@ConditionalOnClass`（有才装）、`@ConditionalOnMissingBean`（可覆盖）、`@ConditionalOnProperty`（一键开关）。
6. 字段默认值 → 零配置可用；构造器绑定 → 不可变更推荐；`@EnableConfigurationProperties` → 不依赖扫描，Starter 首选。
7. 原理：`AutoConfigurationImportSelector` 在 Bean 实例化前读 `.imports` → 筛条件 → 排序 → 解析 `@Bean`。
8. 宽松绑定宽松的是「命名」，不是「类型」；类型错误启动即炸。
9. 两个 processor 生成元数据：configuration-processor 供 IDE 补全，autoconfigure-processor 加速条件判断。
10. 条件注解是 AND 关系；想控制「先后」用 `@AutoConfigureAfter/Before`，不是书写顺序。
11. 实战复盘：Exception-Collector 的 SPI 声明（`.imports`）、元数据、条件注解都用对了；可改进点是「单模块可拆双模块」「可升级构造器绑定」。
